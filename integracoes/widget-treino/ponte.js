/* =====================================================================
   PONTE do widget "VIDA — Meu Treino" (Apps Script na conta Google da dona)
   Planilha privada (conector Google Sheets do widget)  ⇄  Firestore users/{uid} (fonte principal)
   - Aplica no `vg` os eventos que o widget anexou na aba "eventos" (idempotente por id de evento).
   - Devolve à aba "vida" o retrato do plano, da sessão em andamento e do histórico, calculado
     com as MESMAS funções do index.html (extraídas sem reescrever por extrair.mjs).
   - Nenhum token ou chave no código: o acesso ao Firestore usa a autorização OAuth da própria dona
     (ScriptApp.getOAuthToken, escopo datastore); as regras do Firestore não mudam.
   ===================================================================== */
let __D = null; const D = () => __D;
const PONTE_V = 1, PLANO_INI = '2026-12-14', PLANO_FIM = '2027-03-07'; // 12 semanas do plano PMESP (s01 a s12)
const MAX_VG = 900000;

/* ---------- utilidades ---------- */
const hhmm = ts => { const t = new Date(ts); return pad(t.getHours()) + ':' + pad(t.getMinutes()); };
const dOf = ts => isoD(new Date(ts));
const inProg = d => d.workouts.find(w => w.status === 'andamento') || null;
const wOf = (d, sid) => d.workouts.find(w => w.id === sid || (w.wsid || []).includes(sid)) || null;
const exOf = (w, k) => (w.ex || []).find(e => (e.key || exKey(e.name)) === k) || null;
const dayById = (d, did) => { for (const p of d.programs) { const day = (p.days || []).find(x => x.id === did); if (day) return { p, day }; } return null; };
const markOp = (w, id) => { w.wops = [...(w.wops || []), id].slice(-400); };
const hasOp = (d, id) => d.workouts.some(w => (w.wops || []).includes(id));
/** mesmo fechamento do finishSess do index.html (copiado: lá ele fica dentro de uma closure) */
function fechar(w, ts) {
  w.ex.forEach(e => { const ds = exDone(e); e.kg = exMaxKg(e); e.sets = ds.length || e.sets; e.reps = ds.length ? (ds.filter(s => s.kg === e.kg).reduce((m, s) => Math.max(m, s.reps), 0) || ds[0].reps) : 0; });
  w.status = 'concluido'; w.endedAt = w.endedAt || ts; if (w.startedAt) w.dur = Math.max(1, Math.round((w.endedAt - w.startedAt) / 60000));
}

/* ---------- eventos do widget → vg ---------- */
/** aplica 1 evento; devolve { ok, msg, mudou }. Nunca apaga registro. */
function aplicar(d, ev) {
  const x = ev.dados || {}, now = Date.now();
  if (hasOp(d, ev.id)) return { ok: true, msg: 'já aplicado', mudou: false };
  if (ev.tipo === 'inicio') {
    const ja = wOf(d, x.sid); if (ja) { markOp(ja, ev.id); ja.updatedAt = now; return { ok: true, msg: 'sessão já existe', mudou: true }; }
    const cur = inProg(d);
    if (cur) {
      if (cur.dayId === x.did) { cur.wsid = [...(cur.wsid || []), x.sid]; markOp(cur, ev.id); cur.updatedAt = now; return { ok: true, msg: 'continua o treino iniciado no VIDA', mudou: true }; }
      return { ok: false, msg: 'há outro treino em andamento no VIDA (' + (cur.name || '') + ')' };
    }
    const r = dayById(d, x.did); if (!r || r.day.kind !== 'musculacao') return { ok: false, msg: 'ficha não encontrada' };
    const date = ISO_RX.test(x.date || '') ? x.date : dOf(ev.ts), p = r.p, day = r.day;
    const w = { id: x.sid, date, time: hhmm(ev.ts), type: 'musculacao', name: day.name, programId: p.id, dayId: day.id, status: 'andamento', startedAt: ev.ts, recordedAt: ev.ts, source: 'widget', dur: 0,
      ex: day.ex.filter(pe => !pe.desde || pe.desde <= date).map(pe => p.src === 'cowork' ? ftPrefill(newSessEx(pe), pe, d) : newSessEx(pe)), wops: [ev.id], updatedAt: now };
    d.workouts.push(w); return { ok: true, msg: 'treino iniciado', mudou: true };
  }
  if (ev.tipo === 'serie') {
    const w = wOf(d, x.sid); if (!w) return { ok: false, msg: 'sessão não encontrada', espera: true };
    const e = exOf(w, x.ex); if (!e) return { ok: false, msg: 'exercício não está na sessão' };
    const j = Math.round(+x.j); if (!(j >= 0 && j < 20)) return { ok: false, msg: 'série inválida' };
    while (e.setsLog.length <= j) e.setsLog.push({ kg: '', reps: '', done: false });
    const s = e.setsLog[j];
    if ((s.at || 0) > ev.ts) { markOp(w, ev.id); return { ok: true, msg: 'havia registro mais novo', mudou: true }; }
    if (x.kg !== undefined && x.kg !== null && x.kg !== '') s.kg = Math.max(0, Math.round(+x.kg * 100) / 100);
    if (x.reps !== undefined && x.reps !== null && x.reps !== '') s.reps = Math.max(0, Math.round(+x.reps));
    s.done = !!x.done; s.at = ev.ts; e.done = e.setsLog.length > 0 && e.setsLog.every(z => z.done);
    if (w.status === 'concluido') fechar(w, w.endedAt);
    markOp(w, ev.id); w.updatedAt = now; return { ok: true, msg: s.done ? 'série registrada' : 'série desfeita', mudou: true };
  }
  if (ev.tipo === 'fim') {
    const w = wOf(d, x.sid); if (!w) return { ok: false, msg: 'sessão não encontrada', espera: true };
    if (w.status !== 'andamento') { markOp(w, ev.id); return { ok: true, msg: 'já finalizado', mudou: true }; }
    fechar(w, ev.ts); markOp(w, ev.id); w.updatedAt = now; return { ok: true, msg: 'treino finalizado', mudou: true };
  }
  if (ev.tipo === 'corrida') {
    const jr = d.workouts.find(w => w.id === x.rid); if (jr) { markOp(jr, ev.id); return { ok: true, msg: 'corrida já registrada', mudou: true }; }
    const min = Math.round(+x.seg / 60); if (!(min >= 1 && min <= 300)) return { ok: false, msg: 'duração inválida' };
    const date = ISO_RX.test(x.date || '') ? x.date : dOf(ev.ts), r = x.did && dayById(d, x.did);
    const note = [x.plano, x.ciclos != null ? 'ciclos completos: ' + x.ciclos + (x.total ? ' de ' + x.total : '') : '', x.parcial ? 'encerrada antes do fim' : ''].filter(Boolean).join(' · ');
    d.workouts.push({ id: x.rid, date, time: hhmm(x.ini || ev.ts), type: 'cardio', name: String(x.nome || 'Corrida').slice(0, 80), ex: [], dur: 0, kind: 'Corrida', min, km: 0, amb: '', local: '', intens: '', kcal: 0, fc: 0,
      note: note.slice(0, 300), programId: r ? r.p.id : '', dayId: r ? r.day.id : '', status: 'concluido', startedAt: x.ini || null, endedAt: x.fim || ev.ts, recordedAt: ev.ts, source: 'widget', wops: [ev.id], updatedAt: now });
    return { ok: true, msg: 'corrida registrada', mudou: true };
  }
  return { ok: false, msg: 'tipo desconhecido' };
}

/* ---------- vg → retrato para o widget ---------- */
const restS = v => ftSeconds(v) || (/min/.test(String(v || '')) ? (parseInt(v, 10) || 0) * 60 : 0);
function exInfo(pe, d) {
  const st = exStats(exKey(pe.name), d), h = st.h.slice(-5);
  return { id: pe.id, k: exKey(pe.name), n: pe.name, g: pe.grp || '', s: pe.sets, r: pe.reps == null ? '' : String(pe.reps), kg: pe.kg == null ? null : +pe.kg, rest: restS(pe.rest), iso: pe.iso || '',
    ob: pe.note || '', pr: (pe.prog || '').slice(0, 160), demo: !!(pe.demo || pe.gif), wu: pe.warmup || null,
    h: h.map(x => [x.date, x.kg, x.repsAtMax || x.bestReps || 0, x.sets]), max: st.max || 0 };
}
function diaInfo(d, dt, T) {
  const p = progForDate(dt, d), day = p && progDay(p, parseD(dt).getDay(), dt), wd = parseD(dt).getDay();
  const feitos = d.workouts.filter(w => w.date === dt && w.status !== 'andamento');
  const base = { date: dt, wd, feitos: feitos.map(w => ({ id: w.id, t: w.type, n: w.name || '', min: w.min || w.dur || 0, did: w.dayId || '' })) };
  if (!day) return { ...base, k: 'livre', nm: 'Sem treino previsto', st: 'livre' };
  const mus = day.kind === 'musculacao', feito = feitos.some(w => w.dayId === day.id || (mus && w.type === 'musculacao'));
  const st = day.kind === 'descanso' ? 'descanso' : !mus ? (feito ? 'feito' : 'livre') : feito ? 'feito' : dt < T ? 'pendente' : dt === T ? 'hoje' : 'futuro';
  return { ...base, pid: p.id, did: day.id, nm: day.name, k: day.kind, st,
    ex: (day.ex || []).filter(pe => !pe.desde || pe.desde <= dt).map(pe => ({ id: pe.id, n: pe.name, s: pe.sets, r: pe.reps == null ? '' : String(pe.reps), kg: pe.kg == null ? null : +pe.kg })),
    atv: ftAtv(day, dt).map(a => ({ n: a.nome, k: a.kind, c: a.cardio || '', dt: a.detalhe || '', f: ftFase(a, dt) })) };
}
function retrato(d, T, meta) {
  __D = d;
  const ini = PLANO_INI, tot = Math.round((daysBetween(ini, PLANO_FIM) + 1) / 7), semN = Math.max(1, Math.min(tot, Math.floor(daysBetween(ini, T) / 7) + 1));
  const seg = dateAdd(T, -((parseD(T).getDay() + 6) % 7));
  const dias = []; for (let i = -7; i <= 13; i++) dias.push(diaInfo(d, dateAdd(seg, i), T));
  const fichas = {}; dias.forEach(x => { if (x.k === 'musculacao' && !fichas[x.did]) { const r = dayById(d, x.did); fichas[x.did] = { nm: r.day.name, ex: r.day.ex.filter(pe => !pe.desde || pe.desde <= T).map(pe => exInfo(pe, d)) }; } });
  const semanas = []; for (let n = 1; n <= tot; n++) {
    const a = dateAdd(ini, (n - 1) * 7); let plan = 0, feitos = 0;
    for (let i = 0; i < 7; i++) { const x = diaInfo(d, dateAdd(a, i), T); if (x.k === 'musculacao') { plan++; if (x.st === 'feito') feitos++; } }
    semanas.push([n, a, feitos, plan]);
  }
  const cur = inProg(d);
  const sess = cur && { id: cur.id, date: cur.date, did: cur.dayId || '', nm: cur.name || '', ini: cur.startedAt || 0, src: cur.source || 'app',
    ex: (cur.ex || []).map(e => ({ k: e.key || exKey(e.name), n: e.name, done: !!e.done, rest: restS(e.rest || (e.planned || {}).rest), sets: (e.setsLog || []).map(s => [s.kg === '' ? null : s.kg, s.reps === '' ? null : s.reps, s.done ? 1 : 0, s.warmup ? 1 : 0]) })) };
  const runs = d.workouts.filter(w => w.type === 'cardio' && /corr/i.test((w.kind || '') + ' ' + (w.name || '')) && w.status !== 'andamento').sort(wCmp).slice(-8).map(w => [w.date, w.min || 0, w.km || 0, (w.note || '').slice(0, 60)]);
  const taf = d.workouts.filter(w => w.taf).sort(wCmp).slice(-6).map(w => [w.date, w.taf.iso_s ?? null, w.taf.abd_reps ?? null, w.taf.r50_s ?? null, w.taf.r2400_s ?? null]);
  const mus28 = d.workouts.filter(w => w.status !== 'andamento' && w.date > dateAdd(T, -28) && w.date <= T).length;
  const semana = d.workouts.filter(w => w.status !== 'andamento' && w.date >= seg && w.date <= dateAdd(seg, 6)).length;
  return { v: PONTE_V, at: Date.now(), hoje: T, rev: meta.rev, sem: { n: semN, tot, ini }, dias, fichas, sess, semanas, runs, taf,
    freq: { semana, meta: +(d.settings.weekGoal || 0), d28: mus28 }, ok: [...new Set([...(meta.ok || []), ...d.workouts.filter(w => (w.wops || []).length && (w.updatedAt || w.recordedAt || 0) > Date.now() - 21 * 864e5).flatMap(w => w.wops)])].slice(-400), bad: meta.bad || [], pend: meta.pend || 0, err: meta.err || '', conf: meta.conf || 0 };
}

/* ---------- ciclo (independente da plataforma: http e planilha injetados) ---------- */
/** io: { getDoc(mask) → {fields, updateTime} | null, commit(fields, mask, updateTime) → bool, eventos() → [{row,id,ts,tipo,dados,status}], marcar(row, txt),
 *        escreverVida(str), backup(rev, vg), props: {get,set}, hoje() } */
function ciclo(io, o = {}) {
  const evs = io.eventos().filter(e => !e.status || /^espera/.test(e.status));
  const head = io.getDoc(['vgRev']); if (!head) throw new Error('documento do VIDA não encontrado');
  const rev = +(head.fields.vgRev || 0), T = io.hoje();
  if (!evs.length && !o.forcar && String(rev) === io.props.get('rev') && T === io.props.get('dia')) return { nada: true };
  for (let tent = 0; tent < 4; tent++) {
    const doc = io.getDoc(null), f = doc.fields;
    if (+(f.vgSchema || 0) > SCHEMA) throw new Error('versão de dados mais nova que a ponte');
    const vgStr = f.vg, d = JSON.parse(vgStr); __D = d;
    const res = evs.slice().sort((a, b) => a.ts - b.ts || String(a.id).localeCompare(String(b.id))).map(ev => ({ ev, r: aplicar(d, ev) }));
    const mudou = res.some(x => x.r.mudou), ok = res.filter(x => x.r.ok).map(x => x.ev.id);
    const pend = res.filter(x => !x.r.ok && x.r.espera).length, err = res.filter(x => !x.r.ok && !x.r.espera).map(x => x.r.msg).slice(-1)[0] || '';
    let novoRev = +(f.vgRev || 0);
    const ws = { at: Date.now(), n: ok.length, pend, err, conf: o.conf ? Date.now() : 0 };
    if (mudou) {
      d.savedAt = Math.max(Date.now(), d.savedAt || 0);
      const str = JSON.stringify(d); if (str.length > MAX_VG) throw new Error('dados grandes demais para gravar');
      io.backup(novoRev, vgStr); novoRev++;
      if (!io.commit({ vg: str, vgRev: novoRev, vgUpdated: Date.now(), vgDevice: 'widget', widgetSync: ws }, ['vg', 'vgRev', 'vgUpdated', 'vgDevice', 'widgetSync'], doc.updateTime)) continue; // alguém gravou no meio: refaz com a versão nova
    } else if (evs.length || o.conf) io.commit({ widgetSync: ws }, ['widgetSync'], null);
    res.forEach(({ ev, r }) => io.marcar(ev.row, (r.ok ? 'ok' : r.espera ? 'espera' : 'erro') + ' · ' + r.msg + ' · rev ' + novoRev));
    const bad = [...JSON.parse(io.props.get('bad') || '[]'), ...res.filter(x => !x.r.ok && !x.r.espera).map(x => x.ev.id)].slice(-100); io.props.set('bad', JSON.stringify(bad));
    const snap = retrato(d, T, { rev: novoRev, ok: ok.slice(-200), bad, pend, err, conf: ws.conf });
    io.escreverVida(JSON.stringify(snap)); io.props.set('rev', String(novoRev)); io.props.set('dia', T);
    return { aplicados: ok.length, pend, err, rev: novoRev, mudou };
  }
  throw new Error('o VIDA mudou várias vezes durante a gravação; tento de novo no próximo ciclo');
}
