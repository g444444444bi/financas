/* ---------- adaptador Apps Script (planilha + Firestore REST com o OAuth da própria dona) ---------- */
const PROJ = 'financas-50983', FS_BASE = 'https://firestore.googleapis.com/v1/projects/' + PROJ + '/databases/(default)/documents';
const ABA_EV = 'eventos', ABA_VIDA = 'vida', ABA_BK = 'backup', CEL = 40000, MAX_LINHAS_VIDA = 60;
const toFs = v => typeof v === 'string' ? { stringValue: v } : Number.isInteger(v) ? { integerValue: String(v) } : typeof v === 'number' ? { doubleValue: v }
  : v && typeof v === 'object' ? { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toFs(x)])) } } : { nullValue: null };
const fromFs = v => 'stringValue' in v ? v.stringValue : 'integerValue' in v ? +v.integerValue : 'doubleValue' in v ? v.doubleValue : 'mapValue' in v ? Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, fromFs(x)])) : null;
/** localiza o documento do VIDA (users/{uid} com o campo vg); só aceita se houver exatamente um, e guarda o id nas propriedades do script */
function descobrirUid(P, H) {
  const r = UrlFetchApp.fetch(FS_BASE + '/users?pageSize=20&mask.fieldPaths=vgRev', { headers: H(), muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('Firestore ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 300));
  const docs = (JSON.parse(r.getContentText()).documents || []).filter(d => d.fields && d.fields.vgRev);
  if (docs.length !== 1) throw new Error('Esperava 1 documento do VIDA e encontrei ' + docs.length + '. Defina VIDA_UID nas propriedades do script.');
  const id = docs[0].name.split('/').pop(); P.setProperty('VIDA_UID', id); return id;
}
function ioApps(planilha) {
  const P = PropertiesService.getScriptProperties(), H = () => ({ Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'x-goog-user-project': PROJ });
  const uid = P.getProperty('VIDA_UID') || descobrirUid(P, H);
  const docName = 'projects/' + PROJ + '/databases/(default)/documents/users/' + uid;
  const ss = planilha || SpreadsheetApp.getActive(), aba = n => ss.getSheetByName(n) || ss.insertSheet(n);
  return {
    hoje: () => Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM-dd'),
    props: { get: k => P.getProperty('p_' + k), set: (k, v) => P.setProperty('p_' + k, v) },
    getDoc(mask) {
      const q = mask ? '?' + mask.map(m => 'mask.fieldPaths=' + m).join('&') : '';
      const r = UrlFetchApp.fetch(FS_BASE + '/users/' + uid + q, { headers: H(), muteHttpExceptions: true });
      if (r.getResponseCode() === 404) return null; if (r.getResponseCode() !== 200) throw new Error('Firestore ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 300));
      const j = JSON.parse(r.getContentText()); return { updateTime: j.updateTime, fields: Object.fromEntries(Object.entries(j.fields || {}).map(([k, v]) => [k, fromFs(v)])) };
    },
    commit(fields, mask, updateTime) {
      const w = { update: { name: docName, fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, toFs(v)])) }, updateMask: { fieldPaths: mask } };
      if (updateTime) w.currentDocument = { updateTime }; else w.currentDocument = { exists: true };
      const r = UrlFetchApp.fetch(FS_BASE + ':commit', { method: 'post', contentType: 'application/json', headers: H(), payload: JSON.stringify({ writes: [w] }), muteHttpExceptions: true });
      if (r.getResponseCode() === 200) return true; if (r.getResponseCode() === 400 || r.getResponseCode() === 409 || r.getResponseCode() === 412) { if (/FAILED_PRECONDITION|ABORTED/.test(r.getContentText())) return false; }
      throw new Error('Firestore ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 300));
    },
    eventos() {
      const sh = aba(ABA_EV), n = sh.getLastRow(); if (n < 2) return [];
      return sh.getRange(2, 1, n - 1, 6).getValues().map((r, i) => { let dados = {}; try { dados = JSON.parse(r[4] || '{}'); } catch (e) { dados = null; } return { row: i + 2, id: String(r[0] || ''), ts: +r[2] || 0, tipo: String(r[3] || ''), dados, status: String(r[5] || '') }; })
        .filter(e => { if (!e.id || !e.ts || !e.dados) { if (e.id && !e.status) sh.getRange(e.row, 6).setValue('erro · linha inválida'); return false; } return true; });
    },
    marcar(row, txt) { aba(ABA_EV).getRange(row, 6).setValue(txt); },
    escreverVida(str) {
      const sh = aba(ABA_VIDA), parts = []; for (let i = 0; i < str.length; i += CEL) parts.push([str.slice(i, i + CEL)]);
      if (parts.length > MAX_LINHAS_VIDA) throw new Error('retrato grande demais');
      sh.getRange(1, 1, MAX_LINHAS_VIDA, 1).clearContent(); sh.getRange(1, 1, parts.length, 1).setValues(parts);
    },
    backup(rev, vg) {
      const sh = aba(ABA_BK), row = [new Date(), rev]; for (let i = 0; i < vg.length; i += CEL) row.push(vg.slice(i, i + CEL));
      sh.insertRowBefore(1); sh.getRange(1, 1, 1, row.length).setValues([row]); if (sh.getLastRow() > 5) sh.deleteRows(6, sh.getLastRow() - 5);
    },
  };
}
/** gatilho de 5 em 5 minutos (e botão "Sincronizar" do widget → anexa um evento e o ciclo roda) */
function cicloAgendado() { const L = LockService.getScriptLock(); if (!L.tryLock(20000)) return; try { return ciclo(ioApps()); } finally { L.releaseLock(); } }
/** conferência noturna (23h, horário de Brasília): roda mesmo sem eventos e registra a conferência */
function conferencia23h() { const L = LockService.getScriptLock(); if (!L.tryLock(60000)) return; try { return ciclo(ioApps(), { forcar: true, conf: true }); } finally { L.releaseLock(); } }
/** instalação: cria as abas e os 2 gatilhos (rode uma vez pelo editor) */
function instalar() {
  const ss = SpreadsheetApp.getActive();
  [ABA_EV, ABA_VIDA, ABA_BK].forEach(n => ss.getSheetByName(n) || ss.insertSheet(n));
  const ev = ss.getSheetByName(ABA_EV); if (!ev.getRange(1, 1).getValue()) ev.getRange(1, 1, 1, 6).setValues([['id', 'quando', 'ts', 'tipo', 'dados', 'status (ponte)']]);
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('cicloAgendado').timeBased().everyMinutes(5).create();
  ScriptApp.newTrigger('conferencia23h').timeBased().atHour(23).nearMinute(0).everyDays(1).inTimezone('America/Sao_Paulo').create();
  return conferencia23h();
}
