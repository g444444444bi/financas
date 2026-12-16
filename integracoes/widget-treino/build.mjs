// Gera dist/Codigo.gs (colar no Apps Script) a partir do index.html + ponte.js + apps-script.js
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { extrair } from './extrair.mjs';
const here = new URL('.', import.meta.url).pathname, html = readFileSync(here + '../../index.html', 'utf8');
const core = extrair(html), ponte = readFileSync(here + 'ponte.js', 'utf8'), apps = readFileSync(here + 'apps-script.js', 'utf8');
const sha = createHash('sha256').update(html).digest('hex').slice(0, 16);
mkdirSync(here + 'dist', { recursive: true });
const head = `/* VIDA — Meu Treino: ponte planilha ⇄ VIDA. GERADO por build.mjs (não editar à mão). Funções do VIDA extraídas do index.html sha256 ${sha}… */\n`;
writeFileSync(here + 'dist/Codigo.gs', head + core + '\n' + ponte + '\n' + apps);
writeFileSync(here + 'dist/ponte-node.js', head + core + '\n' + ponte + '\n;globalThis.PONTE = { aplicar, retrato, ciclo, setD: d => { __D = d; } };');
writeFileSync(here + 'dist/appsscript.json', JSON.stringify({ timeZone: 'America/Sao_Paulo', runtimeVersion: 'V8', exceptionLogging: 'STACKDRIVER',
  oauthScopes: ['https://www.googleapis.com/auth/spreadsheets.currentonly', 'https://www.googleapis.com/auth/script.external_request', 'https://www.googleapis.com/auth/datastore', 'https://www.googleapis.com/auth/script.scriptapp'] }, null, 2));
console.log('ok', (head + core + ponte + apps).length, 'bytes');
