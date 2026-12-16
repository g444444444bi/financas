/* VIDA — Meu Treino: ponte planilha ⇄ VIDA. GERADO por build.mjs (não editar à mão). Funções do VIDA extraídas do index.html sha256 b066d3d72456a1c4… */
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const pad = n => String(n).padStart(2, '0');
const isoD = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const todayISO = () => isoD(new Date());
const dateAdd = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return isoD(new Date(y, m - 1, d + n)); };
const parseD = iso => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
const daysBetween = (a, b) => Math.round((parseD(b) - parseD(a)) / 864e5);
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const deepEq = (a, b) => {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a), kb = Object.keys(b); if (ka.length !== kb.length) return false;
  return ka.every(k => deepEq(a[k], b[k]));
};
const sum = a => a.reduce((x, y) => x + (+y || 0), 0);
const r2 = n => Math.round((+n || 0) * 100) / 100;
function parseMoney(v) {
  if (typeof v === 'number') return v;
  let s = String(v ?? '').replace(/[R$\s]/g, '');
  if (!s) return 0;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const n = parseFloat(s); return isNaN(n) ? 0 : n;
}
const numv = v => { const n = typeof v === 'number' ? v : parseMoney(v); return isFinite(n) ? n : 0; };
const exKey = n => String(n || '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ');
const VM_EQ = [
  ['Puxada Frontal', 'Puxada frontal pronada'], ['Pulley Triângulo', 'Puxada com triângulo'], ['Supino Articulado Inclinado', 'Supino inclinado articulado'],
  ['Elevação Lateral com Halter', 'Elevação lateral'], ['Tríceps Pulley com Corda', 'Tríceps corda'], ['Agachamento no Smith', 'Agachamento Smith'],
  ['Agachamento búlgaro', 'Búlgaro', 'agachamento bulgaro'], ['Panturrilha no aparelho', 'Panturrilha'],
  ['Elevação pélvica', 'Elevação pélvica na máquina (curto)', 'elevação pélvica maquina'], ['Glúteo no banco romano', 'Gluteo banco romano'],
  ['Panturrilha no banco sóleo', 'Panturrilha no banco', 'panturrilha banco'], ['Prancha abdominal', 'abdm prancha'],
];
const VM_EQM = (() => { const m = {}; VM_EQ.forEach((g, i) => g.forEach(n => { m[exKey(n)] = 'eq' + i; })); return m; })();
const exGrp = k => VM_EQM[k] || k;
const exSameKey = (a, b) => a === b || exGrp(a) === exGrp(b);
const SCHEMA = 2;
const ftSeconds = value => Number(String(value || '').match(/\d+(?=\s*(?:s\b|$))/)?.[0]) || 0;
const nowHM = () => { const t = new Date(); return pad(t.getHours()) + ':' + pad(t.getMinutes()); };
const WD_ORDER = [1, 2, 3, 4, 5, 6, 0];
function exSets(e) {
  if (Array.isArray(e.setsLog) && e.setsLog.length) return e.setsLog.map(s => ({ kg: numv(s.kg), reps: numv(s.reps), done: !!s.done }));
  const n = +e.sets || 0; return Array.from({ length: n }, () => ({ kg: numv(e.kg), reps: numv(e.reps), done: true }));
}
const exDone = e => exSets(e).filter(s => s.done);
const exVolume = e => r2(sum(exDone(e).map(s => s.kg * s.reps)));
const exMaxKg = e => { const a = exDone(e).map(s => s.kg).filter(x => x > 0); return a.length ? Math.max(...a) : 0; };
const exReps = e => sum(exDone(e).map(s => s.reps));
const wCmp = (a, b) => ((a.date || '') + (a.time || '')).localeCompare((b.date || '') + (b.time || '')) || (a.recordedAt || 0) - (b.recordedAt || 0) || String(a.id).localeCompare(String(b.id));
function entryOfEx(w, e) {
  const ds = exDone(e), kg = exMaxKg(e), vol = exVolume(e), reps = exReps(e); if (!kg && !vol && !reps) return null;
  const loads = ds.map(s => s.kg).filter(x => x > 0), atMax = ds.filter(s => s.kg === kg);
  return { date: w.date, time: w.time || '', wid: w.id, pid: w.programId || '', kg, minKg: loads.length ? Math.min(...loads) : 0, vol, reps, bestReps: ds.reduce((m, s) => Math.max(m, s.reps), 0), repsAtMax: atMax.reduce((m, s) => Math.max(m, s.reps), 0), sets: ds.length, setsArr: ds, tag: e.tag || '', note: e.note || '' };
}
function exHistory(key, d = D()) {
  const out = [];
  d.workouts.filter(w => w.status !== 'andamento').slice().sort(wCmp).forEach(w => {
    (w.ex || []).forEach(e => { if (!exSameKey(exKey(e.name), key)) return; const en = entryOfEx(w, e); if (en) out.push(en); });
  });
  return out;
}
function exStats(key, d = D()) {
  const h = exHistory(key, d), loads = h.filter(x => x.kg > 0), mins = h.map(x => x.minKg).filter(x => x > 0);
  const last = h[h.length - 1] || null, prev = h.length > 1 ? h[h.length - 2] : null, max = loads.length ? Math.max(...loads.map(x => x.kg)) : 0;
  const first = loads[0] || null, lastLoad = loads[loads.length - 1] || null;
  return { h, last, prev, max, min: mins.length ? Math.min(...mins) : 0, first, lastLoad, sessions: h.length, bestReps: h.reduce((m, x) => Math.max(m, x.bestReps), 0), lastReps: last ? (last.repsAtMax || last.bestReps || 0) : 0, total: first && lastLoad ? r2(lastLoad.kg - first.kg) : 0, vol: r2(sum(h.map(x => x.vol))) };
}
const sortedProgs = (d = D()) => d.programs.slice().sort((a, b) => b.start.localeCompare(a.start));
function progStatus(p, T = todayISO()) { if (p.closed) return 'concluido'; return T < p.start ? 'planejado' : p.end && T > p.end ? 'concluido' : 'andamento'; }
const progEnd = p => p.closed && (!p.end || p.closed < p.end) ? p.closed : p.end;
const progEndAt = (p, date) => progEnd(p) && progEnd(p) < date ? progEnd(p) : date;
const progForDate = (date, d = D()) => sortedProgs(d).find(p => date >= p.start && date <= progEndAt(p, date)) || null;
const progTemporarySchedules = () => Object.values(D().settings.programSchedules || {});
const progTemp = (p, dt) => p && dt && progTemporarySchedules().find(t => t.prog === p.id && dt >= t.start && dt <= t.end) || null;
const progDay = (p, wd, dt) => { if (!p) return null; const t = progTemp(p, dt), id = (dt && p.exceptions?.[dt]) || (t && t.map[wd]), r = id && p.days.find(x => x.id === id); return r || p.days.find(x => x.wd === wd) || null; };
function progExById(id, d = D()) {
  for (const p of d.programs) {
    for (const day of p.days || []) { const e = (day.ex || []).find(x => x.id === id); if (e) return { p, day, e }; }
    const e = (p.warmupDemos || []).find(x => x.id === id && x.gif);
    if (e) return { p, day: { name: 'Aquecimento' }, e };
  }
  return null;
}
const ftNum = v => v === '' || v == null ? '' : typeof v === 'number' ? v : /^\s*\d+([.,]\d+)?\s*$/.test(String(v)) ? +String(v).replace(',', '.') : '';
function ftLastEx(key, d = D()) {
  const ws = d.workouts.filter(w => w.status !== 'andamento').slice().sort(wCmp); let r = null;
  ws.forEach(w => (w.ex || []).forEach(e => { if ((e.key || exKey(e.name)) !== key) return; const log = e.setsLog; if (log?.length && !log.some(s => !s.warmup)) return; const en = entryOfEx(w, log?.length ? { ...e, setsLog: log.filter(s => !s.warmup) } : e); if (en) r = { w, e, en }; }));
  return r;
}
function ftPrefill(se, pe, d = D()) {
  const alias = pe.demo && progExById(pe.demo, d);
  const history = [se.key, alias && exKey(alias.e.name)].filter(Boolean);
  const L = history.map(key => ftLastEx(key, d)).filter(Boolean).sort((a, b) => wCmp(b.w, a.w))[0], arr = L ? L.en.setsArr : null;
  const rep = String(pe.reps ?? '').match(/^\d+(?=$|[–-]| por | lentas| descidas)/);
  const timed = !!pe.iso || / m$/.test(String(pe.reps));
  se.setsLog = se.setsLog.map((_, j) => {
    const src = arr && (arr[j] || arr[arr.length - 1]);
    const reps = timed ? '' : src && src.reps > 0 ? src.reps : rep ? +rep[0] : '';
    const kg = src ? (src.kg > 0 ? src.kg : src.reps > 0 && pe.kg != null ? 0 : '') : ftNum(pe.kg);
    return { kg, reps, done: false };
  });
  if (pe.warmup) {
    se.setsLog.unshift({ ...pe.warmup, warmup: true, done: false });
    se.planned.warmup = pe.warmup;
  }
  if (L) se.ref = { date: L.w.date, sets: arr.map(s => ({ kg: s.kg, reps: s.reps })) };
  const rest = pe.rest || '', iso = pe.iso || '';
  if (rest) se.rest = String(rest); if (iso) se.iso = String(iso);
  if (pe.rest || pe.iso) se.planned = { ...se.planned, rest: pe.rest || null, iso: pe.iso || null };
  return se;
}
const newSessEx = pe => ({ key: exKey(pe.name), name: pe.name, planned: { sets: pe.sets || null, reps: pe.reps || null, kg: pe.kg || null }, sets: pe.sets || 3, reps: 0, kg: 0, done: false, setsLog: Array.from({ length: pe.sets || 3 }, () => ({ kg: '', reps: '', done: false })), tag: '', note: '' });
const ISO_RX = /^\d{4}-\d{2}-\d{2}$/, ftDates = v => Array.isArray(v) ? v.filter(x => ISO_RX.test(x)).slice(0, 60) : [];
const ftSec = v => Math.max(0, Math.min(7200, Math.round(+v || 0)));
const ftAtvOn = (a, dt) => (!a.desde || a.desde <= dt) && (!a.ate || dt <= a.ate) && (!(a.datas && a.datas.length) || a.datas.includes(dt)) && !(a.fora || []).includes(dt);
const ftFase = (a, dt) => (a.int || []).filter(f => !f.desde || f.desde <= dt).pop() || null;
function ftAtv(day, dt) { return ((day && day.atv) || []).filter(a => ftAtvOn(a, dt)); }
function mergeSets(a, b) {
  if (!a || !b || !Array.isArray(a.ex) || !Array.isArray(b.ex)) return a;
  let o = null; const cp = () => o || (o = { ...a, ex: a.ex.map(x => ({ ...x, setsLog: Array.isArray(x.setsLog) ? x.setsLog.map(y => ({ ...y })) : x.setsLog })) });
  a.ex.forEach((e, i) => {
    const k = e.key || exKey(e.name), f = b.ex.find(x => (x.key || exKey(x.name)) === k); if (!f || !Array.isArray(e.setsLog) || !Array.isArray(f.setsLog)) return;
    f.setsLog.forEach((t, j) => { const s = e.setsLog[j]; if (s && t && (t.at || 0) > (s.at || 0) && !deepEq(s, t)) { const c = cp().ex[i]; c.setsLog[j] = { ...t }; c.done = c.setsLog.length > 0 && c.setsLog.every(x => x.done); } });
  });
  const ops = [...new Set([...(a.wops || []), ...(b.wops || [])])]; if (ops.length > (a.wops || []).length) { cp().wops = ops.slice(-400); }
  return o || a;
}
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
