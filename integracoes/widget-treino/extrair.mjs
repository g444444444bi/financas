// Extrai do index.html, sem reescrever, as funções do VIDA usadas pela ponte do widget.
import { readFileSync } from 'node:fs';
export const NOMES = ['uid', 'pad', 'isoD', 'todayISO', 'dateAdd', 'parseD', 'daysBetween', 'isObj', 'deepEq', 'sum', 'r2', 'parseMoney', 'numv', 'exKey', 'VM_EQ', 'VM_EQM', 'exGrp', 'exSameKey', 'SCHEMA', 'ftSeconds', 'nowHM', 'WD_ORDER',
  'exSets', 'exDone', 'exVolume', 'exMaxKg', 'exReps', 'wCmp', 'entryOfEx', 'exHistory', 'exStats', 'sortedProgs', 'progStatus', 'progEnd', 'progEndAt', 'progForDate',
  'progTemporarySchedules', 'progTemp', 'progDay', 'progExById', 'ftNum', 'ftLastEx', 'ftPrefill', 'newSessEx', 'ISO_RX', 'ftSec', 'ftAtvOn', 'ftFase', 'ftAtv', 'mergeSets'];
export function extrair(html, nomes = NOMES) {
  const src = html.match(/<script(?![^>]*src)[^>]*>([\s\S]*?)<\/script>/)[1], lines = src.split('\n'), out = [];
  for (const n of nomes) {
    const re = new RegExp('^(?:async )?(?:function\\s+' + n + '\\s*\\(|const\\s+' + n + '\\s*=)');
    let i = lines.findIndex(l => re.test(l)), multi = /^const\s+\w+\s*=.*,\s*\w+\s*=/; if (i < 0) { const j = lines.findIndex(l => new RegExp('^const\\s.*[ ,]' + n + '\\s*=').test(l)); if (j < 0) throw new Error('não achei ' + n); i = j; }
    let dep = 0, buf = [];
    for (let k = i; k < lines.length; k++) {
      const l = lines[k]; buf.push(l);
      for (const ch of l.replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`|\/\/.*$/g, '')) { if ('{(['.includes(ch)) dep++; else if ('})]'.includes(ch)) dep--; }
      if (dep <= 0 && (/[;}]\s*(\/\/.*)?$/.test(l))) break;
    }
    const txt = buf.join('\n'); if (!out.includes(txt)) out.push(txt);
  }
  return out.join('\n');
}
if ((process.argv[1] || '').endsWith('extrair.mjs')) console.log(extrair(readFileSync(process.argv[2], 'utf8')).length);
