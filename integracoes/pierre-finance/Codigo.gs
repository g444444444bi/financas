/**
 * VIDA — integração Pierre Finance (somente leitura: Pierre Finance → VIDA)
 *
 * Roda no Google Apps Script da própria dona (gratuito), sem Mac, sem Claude e sem tokens:
 *  - todo dia às 23h (America/Sao_Paulo) sincroniza tudo;
 *  - a cada minuto confere se o botão "Sincronizar com Pierre Finance" do VIDA foi tocado (campo pierreReq).
 * Acesso ao Pierre: API oficial (https://docs.pierre.finance), só chamadas GET de leitura, chave pessoal
 * guardada SOMENTE nas Propriedades do script (PIERRE_API_KEY). Nada é criado, alterado ou excluído no Pierre.
 * Escrita no VIDA: Firestore REST com o OAuth da própria dona, apenas nos campos `pierre` e `pierreSync`
 * do documento users/{uid}. O campo `vg` (lançamentos manuais, apartamento, PMSP, treinos) nunca é tocado.
 * Histórico completo: planilha privada criada pelo instalar() (abas transacoes, historico, backup, bruto).
 */
const PROJ = 'financas-50983', FS_BASE = 'https://firestore.googleapis.com/v1/projects/' + PROJ + '/databases/(default)/documents';
const PIERRE = ['https://www.pierre.finance', 'https://pierre.finance'];
const TZ = 'America/Sao_Paulo', LIM_FS = 150000, CEL = 45000;
const COLS = ['id', 'data', 'tipo', 'valor', 'descricao', 'categoria', 'conta', 'status', 'parcela', 'hash', 'json', 'importada_em', 'atualizada_em'];

/* ---------------- núcleo puro (testável fora do Apps Script) ---------------- */
const Nucleo = (() => {
  const num = v => { const n = typeof v === 'string' ? parseFloat(v.replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')) : +v; return isFinite(n) ? n : 0; };
  const dia = v => { if (!v) return ''; const s = String(v); if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10); const m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/); if (m) return m[3] + '-' + m[2] + '-' + m[1]; const d = new Date(s); return isNaN(d) ? '' : d.toISOString().slice(0, 10); };
  const pick = (o, ks) => { for (const k of ks) { const v = k.split('.').reduce((a, p) => a == null ? a : a[p], o); if (v !== undefined && v !== null && v !== '') return v; } return undefined; };
  const h32 = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
  /** remove nulos/vazios para economizar espaço, preservando todo o conteúdo útil */
  const enxuto = o => Array.isArray(o) ? o.map(enxuto) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && !v.length)).map(([k, v]) => [k, enxuto(v)])) : o;
  const lista = j => Array.isArray(j) ? j : j && Array.isArray(j.data) ? j.data : j && j.data && typeof j.data === 'object' ? (Array.isArray(j.data.items) ? j.data.items : Array.isArray(j.data.transactions) ? j.data.transactions : []) : [];
  /** transação do Pierre → linha normalizada (id estável; sem id, usa impressão digital do conteúdo) */
  function tx(t) {
    const d = dia(pick(t, ['date', 'transactionDate', 'postDate', 'createdAt'])), raw = num(pick(t, ['amount', 'value', 'valor']) || 0);
    const ds = String(pick(t, ['description', 'descriptionRaw', 'merchant.name', 'name']) || '').trim();
    const acc = String(pick(t, ['accountId', 'account.id', 'account_id']) || '');
    const ty = String(pick(t, ['type', 'transactionType']) || '').toUpperCase();
    const accT = String(pick(t, ['accountType', 'account.type']) || '').toUpperCase();
    // DEBIT/CREDIT do Open Finance; sem tipo, usa o sinal (cartão: positivo = gasto)
    const tp = ty === 'CREDIT' ? 'in' : ty === 'DEBIT' ? 'out' : accT === 'CREDIT' ? (raw >= 0 ? 'out' : 'in') : (raw < 0 ? 'out' : 'in');
    const cc = t.creditCardMetadata || {}, pn = pick(t, ['creditCardMetadata.installmentNumber', 'installmentNumber']), pt = pick(t, ['creditCardMetadata.totalInstallments', 'totalInstallments']);
    const id = String(pick(t, ['id', 'transactionId', '_id']) || 'h' + h32([d, raw, ds, acc].join('|')));
    const r = { id, d, tp, v: Math.round(Math.abs(raw) * 100) / 100, ds, cat: String(pick(t, ['category', 'categoryName', 'category.name']) || ''), acc, st: String(pick(t, ['status']) || ''), par: pn && pt ? pn + '/' + pt : '' };
    r.hash = h32(JSON.stringify([r.d, r.tp, r.v, r.ds, r.cat, r.acc, r.st, r.par, cc.billId || '']));
    return r;
  }
  /** upsert por id: nunca duplica; devolve contagens e suspeitas (mesmo dia/valor/descrição/conta com ids diferentes) */
  function mesclar(existentes, novas) {
    const por = new Map(existentes.map(e => [e.id, e])), res = { novos: [], atual: [], iguais: 0 };
    const vistos = new Set();
    for (const n of novas) {
      if (!n.d || vistos.has(n.id)) continue; vistos.add(n.id);
      const e = por.get(n.id);
      if (!e) { res.novos.push(n); por.set(n.id, n); } else if (e.hash !== n.hash) { res.atual.push(n); por.set(n.id, n); } else res.iguais++;
    }
    const chave = new Map(); let dup = 0;
    for (const x of por.values()) { const k = [x.d, x.tp, x.v, x.ds.toLowerCase(), x.acc, x.par].join('|'); if (chave.has(k)) dup++; else chave.set(k, x.id); }
    res.todas = [...por.values()].sort((a, b) => b.d.localeCompare(a.d) || a.id.localeCompare(b.id)); res.suspeitas = dup;
    return res;
  }
  /** movimentações que não são receita nem despesa: entre contas próprias, pagamento de fatura (a compra já contou no cartão), aplicação/resgate */
  const NEUTRAS = /mesma titularidade|pagamento de cart[aã]o|^investimentos$|aplica[cç][aã]o|resgate/i;
  const NEUTRAS_DS = /pagamento de fatura|fatura paga|pagamento com saldo|aplicacao|aplicação|resgate|cofrinho/i;
  const neutra = x => NEUTRAS.test(x.cat || '') || NEUTRAS_DS.test(x.ds || '') ? 1 : 0;
  /** assinaturas/recorrentes: mesma descrição, valor parecido, em 3+ meses distintos (detectado, não inventado) */
  function recorrentes(todas) {
    const g = new Map();
    for (const x of todas) { if (x.tp !== 'out' || neutra(x)) continue; const k = x.ds.toLowerCase().replace(/\d{2}\/\d{2}|\d+/g, '').replace(/\s+/g, ' ').trim(); if (!k) continue; const a = g.get(k) || []; a.push(x); g.set(k, a); }
    const out = [];
    for (const [k, a] of g) { const meses = new Set(a.map(x => x.d.slice(0, 7))); if (meses.size < 3) continue; const vs = a.map(x => x.v).sort((p, q) => p - q), med = vs[Math.floor(vs.length / 2)]; if (vs.filter(v => Math.abs(v - med) <= med * 0.15).length < 3) continue; const ult = a.reduce((m, x) => x.d > m.d ? x : m); out.push({ ds: ult.ds, cat: ult.cat, v: med, meses: meses.size, ult: ult.d, acc: ult.acc }); }
    return out.sort((p, q) => q.v - p.v);
  }
  /** resumos mensais (histórico completo) e por categoria (últimos 13 meses) */
  function resumos(todas, hojeYM) {
    const mensal = {}, catMes = {}, lim = ymAdd(hojeYM, -12);
    for (const x of todas) {
      if (x.st && /PENDING|PENDENTE/i.test(x.st)) continue;
      const ym = x.d.slice(0, 7), m = mensal[ym] = mensal[ym] || [0, 0, 0, 0];
      if (neutra(x)) { m[3]++; continue; }
      m[x.tp === 'in' ? 0 : 1] = Math.round((m[x.tp === 'in' ? 0 : 1] + x.v) * 100) / 100; m[2]++;
      if (x.tp === 'out' && ym >= lim) { const c = catMes[ym] = catMes[ym] || {}; const k = x.cat || 'Sem categoria'; c[k] = Math.round(((c[k] || 0) + x.v) * 100) / 100; }
    }
    return { mensal, catMes };
  }
  function ymAdd(ym, n) { const [y, m] = ym.split('-').map(Number), d = new Date(Date.UTC(y, m - 1 + n, 1)); return d.toISOString().slice(0, 7); }
  /** monta o campo `pierre` do Firestore dentro do limite; o histórico integral fica na planilha */
  function pacote(base, todas, lim, accIds) {
    const ix = new Map((accIds || []).map((id, i) => [String(id), i]));
    const T = todas.map(x => { const r = [x.d, x.tp === 'in' ? 1 : 0, x.v, x.ds, x.cat, ix.has(x.acc) ? ix.get(x.acc) : -1, /POSTED/i.test(x.st) ? '' : x.st, x.par, neutra(x)]; while (r.length > 6 && (r[r.length - 1] === '' || r[r.length - 1] === 0)) r.pop(); return r; });
    let n = T.length, s;
    for (; ;) { s = JSON.stringify(Object.assign({}, base, { tx: T.slice(0, n), txTotal: T.length, txDe: n ? T[n - 1][0] : '' })); if (s.length <= lim || n === 0) break; n = Math.max(0, Math.floor(n * Math.min(0.95, lim / s.length * 0.98))); }
    if (s.length > lim) { const b2 = Object.assign({}, base); delete b2.livro; delete b2.bruto; s = JSON.stringify(Object.assign(b2, { tx: [], txTotal: T.length, txDe: '' })); }
    return { str: s, n };
  }
  /** divergências: saldo consolidado × soma das contas e contagem informada × recebida */
  function divergencias(contas, saldo, txResp, recebidas) {
    const av = [];
    const tot = saldo && typeof saldo === 'object' ? num(pick(saldo, ['totalBalance', 'total', 'balance', 'netWorth'])) : 0;
    const soma = contas.filter(c => !/CREDIT|LOAN/i.test(String(c.type || c.accountType || ''))).reduce((a, c) => a + num(pick(c, ['balance', 'currentBalance', 'availableBalance']) || 0), 0);
    if (tot && Math.abs(tot - soma) > 1) av.push('Saldo consolidado do Pierre (' + tot.toFixed(2) + ') difere da soma das contas (' + soma.toFixed(2) + ').');
    for (const r of txResp) if (r && typeof r.count === 'number' && r.count !== lista(r).length) av.push('Pierre informou ' + r.count + ' transações e enviou ' + lista(r).length + ' em um dos períodos.');
    return av;
  }
  return { num, dia, pick, h32, enxuto, lista, tx, mesclar, resumos, ymAdd, pacote, divergencias, neutra, recorrentes };
})();

/** tira das faturas/parcelas as listas de transações embutidas (já estão em tx) e identificadores internos */
function sem_(o) { return JSON.parse(JSON.stringify(o, (k, v) => k === 'transactions' || k === 'userId' || k === 'itemId' || k === 'connectorImageUrl' || /^[A-Za-z0-9+/=]{40,}$/.test(k) ? undefined : v)); }
/* ---------------- Pierre Finance (somente GET) ---------------- */
function pierreGet_(key, tool, q) {
  const qs = Object.keys(q || {}).filter(k => q[k] !== undefined && q[k] !== '').map(k => k + '=' + encodeURIComponent(q[k])).join('&');
  let ultimo = '';
  for (const base of PIERRE) {
    const r = UrlFetchApp.fetch(base + '/tools/api/' + tool + (qs ? '?' + qs : ''), { method: 'get', headers: { Authorization: 'Bearer ' + key, Accept: 'application/json' }, muteHttpExceptions: true, followRedirects: true });
    const c = r.getResponseCode(), t = r.getContentText();
    if (c === 200) { try { return JSON.parse(t); } catch (e) { ultimo = tool + ': resposta não-JSON'; continue; } }
    if (c === 401 || c === 403) { let j = {}; try { j = JSON.parse(t); } catch (e) { } throw new Error('Pierre recusou o acesso (' + c + (j.type ? ' · ' + j.type : '') + (j.message ? ' · ' + String(j.message).slice(0, 140) : '') + ')'); }
    let det = ''; try { const j = JSON.parse(t); det = [j.error, j.message].filter(Boolean).join(' · '); } catch (e) { }
    ultimo = tool + ': HTTP ' + c + (det ? ' · ' + String(det).slice(0, 160) : '');
  }
  throw new Error(ultimo);
}

/* ---------------- Firestore (OAuth da dona; só os campos pierre/pierreSync) ---------------- */
const toFs = v => typeof v === 'string' ? { stringValue: v } : Number.isInteger(v) ? { integerValue: String(v) } : typeof v === 'number' ? { doubleValue: v }
  : v && typeof v === 'object' ? { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toFs(x)])) } } : { nullValue: null };
const fromFs = v => 'stringValue' in v ? v.stringValue : 'integerValue' in v ? +v.integerValue : 'doubleValue' in v ? v.doubleValue : 'mapValue' in v ? Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, fromFs(x)])) : null;
function fs_() {
  const P = PropertiesService.getScriptProperties(), H = { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'x-goog-user-project': PROJ };
  let uid = P.getProperty('VIDA_UID');
  if (!uid) {
    const r = UrlFetchApp.fetch(FS_BASE + '/users?pageSize=20&mask.fieldPaths=vgRev', { headers: H, muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) throw new Error('Firestore ' + r.getResponseCode());
    const docs = (JSON.parse(r.getContentText()).documents || []).filter(d => d.fields && d.fields.vgRev);
    if (docs.length !== 1) throw new Error('Esperava 1 documento do VIDA e encontrei ' + docs.length + '. Defina VIDA_UID nas propriedades do script.');
    uid = docs[0].name.split('/').pop(); P.setProperty('VIDA_UID', uid);
  }
  const url = FS_BASE + '/users/' + uid, docName = 'projects/' + PROJ + '/databases/(default)/documents/users/' + uid;
  return {
    get(mask) {
      const r = UrlFetchApp.fetch(url + '?' + mask.map(m => 'mask.fieldPaths=' + m).join('&'), { headers: H, muteHttpExceptions: true });
      if (r.getResponseCode() !== 200) throw new Error('Firestore ' + r.getResponseCode());
      const j = JSON.parse(r.getContentText()); return Object.fromEntries(Object.entries(j.fields || {}).map(([k, v]) => [k, fromFs(v)]));
    },
    set(fields) { // updateMask restrito: nenhum outro campo do documento é alterado
      const w = { update: { name: docName, fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, toFs(v)])) }, updateMask: { fieldPaths: Object.keys(fields) }, currentDocument: { exists: true } };
      const r = UrlFetchApp.fetch(FS_BASE + ':commit', { method: 'post', contentType: 'application/json', headers: H, payload: JSON.stringify({ writes: [w] }), muteHttpExceptions: true });
      if (r.getResponseCode() !== 200) throw new Error('Firestore ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 200));
    },
  };
}

/* ---------------- planilha privada (histórico integral, log e backup) ---------------- */
function planilha_() {
  const P = PropertiesService.getScriptProperties(); let id = P.getProperty('PLANILHA_ID'), ss = null;
  if (id) try { ss = SpreadsheetApp.openById(id); } catch (e) { ss = null; }
  if (!ss) { ss = SpreadsheetApp.create('VIDA — Pierre Finance (sincronização privada)'); P.setProperty('PLANILHA_ID', ss.getId()); }
  const aba = (n, cab) => { let s = ss.getSheetByName(n); if (!s) { s = ss.insertSheet(n); if (cab) s.getRange(1, 1, 1, cab.length).setValues([cab]).setFontWeight('bold'); s.setFrozenRows(cab ? 1 : 0); } return s; };
  const tx = aba('transacoes', COLS), hist = aba('historico', ['quando', 'origem', 'resultado', 'novos', 'atualizados', 'iguais', 'total', 'suspeitas', 'segundos', 'avisos/erro']), bk = aba('backup', null), bruto = aba('bruto', ['quando', 'endpoint', 'json']);
  const s1 = ss.getSheets()[0]; if (s1.getName() === 'Sheet1' || s1.getName() === 'Página1') { if (!s1.getLastRow()) ss.deleteSheet(s1); }
  return {
    ss,
    ler() {
      const n = tx.getLastRow(); if (n < 2) return [];
      return tx.getRange(2, 1, n - 1, COLS.length).getValues().map((r, i) => ({ row: i + 2, id: String(r[0]), d: String(r[1]), tp: String(r[2]), v: +r[3], ds: String(r[4]), cat: String(r[5]), acc: String(r[6]), st: String(r[7]), par: String(r[8]), hash: String(r[9]) })).filter(x => x.id);
    },
    gravar(res, brutos, agora) {
      const linha = x => [x.id, x.d, x.tp, x.v, x.ds, x.cat, x.acc, x.st, x.par, x.hash, (brutos.get(x.id) || '').slice(0, CEL)];
      for (const x of res.atual) { if (!x.row) continue; tx.getRange(x.row, 1, 1, 11).setValues([linha(x)]); tx.getRange(x.row, 13).setValue(agora); }
      if (res.novos.length) { const L = res.novos.map(x => linha(x).concat([agora, agora])); tx.getRange(tx.getLastRow() + 1, 1, L.length, COLS.length).setValues(L); }
      tx.getRange(2, 2, Math.max(1, tx.getLastRow() - 1), 1).setNumberFormat('@');
    },
    log(r) { hist.insertRowBefore(2); hist.getRange(2, 1, 1, 10).setValues([[new Date(), r.origem, r.ok, r.novos, r.atual, r.iguais || 0, r.total, r.dup || 0, r.seg, String(r.erro || r.avisos || '').slice(0, 5000)]]); },
    backup(str) { if (!str) return; const row = [new Date()]; for (let i = 0; i < str.length; i += CEL) row.push(str.slice(i, i + CEL)); bk.insertRowBefore(1); bk.getRange(1, 1, 1, row.length).setValues([row]); if (bk.getLastRow() > 10) bk.deleteRows(11, bk.getLastRow() - 10); },
    bruto(ep, obj) { const s = JSON.stringify(obj); bruto.insertRowBefore(2); bruto.getRange(2, 1, 1, 3).setValues([[new Date(), ep, s.slice(0, CEL)]]); if (bruto.getLastRow() > 400) bruto.deleteRows(401, bruto.getLastRow() - 400); },
  };
}

/* ---------------- sincronização ---------------- */
function sincronizar_(origem, reqAt) {
  const t0 = Date.now(), P = PropertiesService.getScriptProperties(), key = (P.getProperty('PIERRE_API_KEY') || '').trim();
  const F = fs_(), hoje = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'), agora = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss');
  const ant = F.get(['pierreSync']).pierreSync || {}; let h = []; try { h = JSON.parse(ant.h || '[]'); } catch (e) { }
  const fim = r => {
    r.seg = Math.round((Date.now() - t0) / 100) / 10; r.origem = origem;
    h.unshift({ at: t0, o: origem, ok: r.ok, n: r.novos || 0, u: r.atual || 0, t: r.total || 0, e: String(r.erro || '').slice(0, 160) }); h = h.slice(0, 30);
    const st = { at: t0, ok: r.ok, origem, novos: r.novos || 0, atual: r.atual || 0, total: r.total || 0, dup: r.dup || 0, contas: r.contas || 0, erro: String(r.erro || '').slice(0, 300), avisos: String(r.avisos || '').slice(0, 1500), seg: r.seg, reqAt: reqAt || ant.reqAt || 0, h: JSON.stringify(h) };
    const f = { pierreSync: st }; if (r.pacote) f.pierre = r.pacote; F.set(f);
    try { planilha_().log(r); } catch (e) { }
    return r;
  };
  if (!key || !/^sk-/.test(key)) return fim({ ok: 'erro', erro: 'Chave da API do Pierre não configurada (PIERRE_API_KEY nas propriedades do script).' });
  const S = planilha_(), avisos = [], G = (tool, q) => { const j = pierreGet_(key, tool, q); try { S.bruto(tool, j); } catch (e) { } return j; };
  const opc = (tool, q) => { try { return G(tool, q); } catch (e) { avisos.push(tool + ': ' + e.message); return null; } };
  try {
    const info = opc('get-api-key-info', {});
    const contasR = G('get-accounts', {}), contas = Nucleo.lista(contasR);
    const saldoR = opc('get-balance', {});
    // transações: 1ª carga em janelas semestrais (5 anos; a API aceita no máximo 12 meses por consulta); depois, últimos 120 dias (pega edições de categoria e pendentes)
    const existentes = S.ler(), janelas = [], fimJ = Utilities.formatDate(new Date(Date.now() + 62 * 864e5), TZ, 'yyyy-MM-dd');
    if (!existentes.length || origem === 'completa') { for (let a = 10; a >= 1; a--) janelas.push([Nucleo.ymAdd(hoje.slice(0, 7), -6 * a) + '-01', Nucleo.ymAdd(hoje.slice(0, 7), -6 * (a - 1)) + '-01']); janelas[janelas.length - 1][1] = fimJ; }
    else janelas.push([Utilities.formatDate(new Date(Date.now() - 120 * 864e5), TZ, 'yyyy-MM-dd'), fimJ]);
    const txResp = [], novas = [], brutos = new Map();
    for (const [a, b] of janelas) { const r = G('get-transactions', { startDate: a, endDate: b, includeStatus: 'POSTED,PENDING', format: 'raw' }); txResp.push(r); for (const t of Nucleo.lista(r)) { const n = Nucleo.tx(t); novas.push(n); brutos.set(n.id, JSON.stringify(Nucleo.enxuto(t))); } }
    const res = Nucleo.mesclar(existentes, novas);
    const porId = new Map(existentes.map(e => [e.id, e.row])); res.atual.forEach(x => { x.row = porId.get(x.id); });
    S.gravar(res, brutos, agora);
    const faturas = opc('get-bills', {}), resumoFat = opc('get-bill-summary', {});
    const parcelas = opc('get-installments', { startDate: Nucleo.ymAdd(hoje.slice(0, 7), -24) + '-01', endDate: Nucleo.ymAdd(hoje.slice(0, 7), 36) + '-01' });
    avisos.push.apply(avisos, Nucleo.divergencias(contas, saldoR && saldoR.data, txResp, novas.length));
    if (res.suspeitas) avisos.push(res.suspeitas + ' possível(is) duplicidade(s) no próprio Pierre (mesmo dia, valor, descrição e conta com ids diferentes) — mantidas como vieram, marcadas para conferência.');
    const R = Nucleo.resumos(res.todas, hoje.slice(0, 7)), E = Nucleo.enxuto;
    const base = {
      v: 1, at: t0, plano: info ? E(info.data || info.subscription || info.plan || null) : null,
      contas: E(sem_(contas)), saldo: saldoR ? E(saldoR.data) : null,
      faturas: faturas ? E(sem_(Nucleo.lista(faturas))) : null, faturaAtual: resumoFat ? E(sem_(resumoFat.data || null)) : null, faturaObs: resumoFat ? resumoFat.recommendations || '' : '',
      parcelas: parcelas ? E(sem_({ resumo: parcelas.summary, compras: parcelas.purchases })) : null,
      recorrentes: Nucleo.recorrentes(res.todas),
      mensal: R.mensal, catMes: R.catMes,
    };
    const pk = Nucleo.pacote(base, res.todas, LIM_FS, contas.map(c => c.id));
    try { S.backup(F.get(['pierre']).pierre || ''); } catch (e) { avisos.push('backup prévio: ' + e.message); }
    if (pk.n < res.todas.length) avisos.push('No app aparecem as ' + pk.n + ' transações mais recentes (desde ' + (pk.n ? res.todas[pk.n - 1].d : '—') + '); o histórico integral (' + res.todas.length + ') está na planilha privada e nos totais mensais.');
    const neu = res.todas.filter(Nucleo.neutra).length; if (neu) avisos.push(neu + ' movimentação(ões) entre contas próprias, pagamento de fatura ou aplicação/resgate não contam como receita/despesa.');
    return fim({ ok: avisos.some(a => /: (HTTP|Pierre|resposta)/.test(a)) ? 'parcial' : 'ok', novos: res.novos.length, atual: res.atual.length, iguais: res.iguais, total: res.todas.length, dup: res.suspeitas, contas: contas.length, avisos: avisos.join('\n'), pacote: pk.str });
  } catch (e) {
    return fim({ ok: 'erro', erro: e.message, avisos: avisos.join('\n') });
  }
}

/* ---------------- gatilhos e utilitários ---------------- */
/** 23h, horário de Brasília */
function sincronizar23h() { const L = LockService.getScriptLock(); if (!L.tryLock(120000)) return; try { sincronizar_('automática 23h'); } finally { L.releaseLock(); } }
/** a cada minuto: atende o botão do VIDA (lê só dois campos pequenos) */
function verificarPedido() {
  const L = LockService.getScriptLock(); if (!L.tryLock(1000)) return;
  try { const d = fs_().get(['pierreReq', 'pierreSync']), req = +d.pierreReq || 0; if (req && req > (+(d.pierreSync || {}).reqAt || 0)) sincronizar_('manual (botão do VIDA)', req); }
  finally { L.releaseLock(); }
}
/** manual pelo editor */
function sincronizarAgora() { return sincronizar_('manual (editor)'); }
/** recarrega os 5 anos inteiros (upsert: não duplica) */
function sincronizarCompleto() { return sincronizar_('completa'); }
/** instalação: cria a planilha privada e os 2 gatilhos deste projeto, e faz a 1ª sincronização */
function instalar() {
  planilha_();
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t)); // só os gatilhos DESTE projeto
  ScriptApp.newTrigger('sincronizar23h').timeBased().atHour(23).nearMinute(0).everyDays(1).inTimezone(TZ).create();
  ScriptApp.newTrigger('verificarPedido').timeBased().everyMinutes(1).create();
  return sincronizar_('instalação');
}
/** diagnóstico sem expor a chave */
function testarConexao() {
  const key = (PropertiesService.getScriptProperties().getProperty('PIERRE_API_KEY') || '').trim();
  if (!key) return Logger.log('PIERRE_API_KEY ausente');
  const c = Nucleo.lista(pierreGet_(key, 'get-accounts', {}));
  Logger.log('Pierre OK · ' + c.length + ' conta(s) · chave termina em …' + key.slice(-4) + ' · planilha ' + planilha_().ss.getUrl());
}
if (typeof module !== 'undefined') module.exports = { Nucleo };
