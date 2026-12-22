/*
 * Riga 86, cura 1, pezzo 3: le forme di segreto nelle segnalazioni PUBBLICHE. Le 41 forme della verifica avversaria (sonda s1, «in chiaro
 *   9, bloccate 0») piu 20 nuove: ognuna oscurata o bloccata, mai in chiaro. 40 segnalazioni normali: al massimo 2 falsi blocchi.
 * ⛔ Chiavi FINTE, inventate, e spezzate nel sorgente (prefissi a pezzi) perche nessuno scanner le scambi per vere.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { preparaSegnalazione, reteDiSicurezza, normalizzaTesto } from '../src/segnalazione-comune.mjs';

const B = 'A1b2C3d4E5f6G7h8J9k0L1m2N3p4Q5r6S7t8U9v0W1x2Y3z4';
const SK = 's' + 'k-';
const ANT = SK + 'ant-' + 'api03-';
const b64 = (s) => Buffer.from(s).toString('base64');
const MII = 'MI' + 'IEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQC7';
export const FORME_41 = [
  ['openai sk-proj', `key ${SK}proj-${B}abcdEF`, `${B}abcdEF`],
  ['openai sk- vecchia', `${SK}${B}`, B],
  ['anthropic', `${ANT}${B}-xyzQ`, `${B}-xyzQ`],
  ['github ghp', 'gh' + 'p_' + B.slice(0, 36), B.slice(0, 36)],
  ['github_pat', 'github' + '_pat_11ABCDEFG0' + B.slice(0, 40), B.slice(0, 40)],
  ['gho', 'gh' + 'o_' + B.slice(0, 36), B.slice(0, 36)],
  ['aws id', 'AK' + 'IAIOSFODNN7EXAMPLQ', 'IOSFODNN7EXAMPLQ'],
  ['aws secret', 'aws_secret_access_key = ' + 'wJalrXUtnFEMI/K7MDENG/' + 'bPxRfiCYEXAMPLEKEY', 'wJalrXUtnFEMI/K7MDENG/bPxRfiCY'],
  ['google AIza', 'AI' + 'zaSyD' + B.slice(0, 32), B.slice(0, 32)],
  ['slack xoxb', 'xo' + 'xb-1234567890-1234567890123-' + B.slice(0, 24), B.slice(0, 24)],
  ['stripe live', 's' + 'k_live_' + B.slice(0, 30), B.slice(0, 30)],
  ['JWT', 'ey' + 'JhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4ifQ.' + 'SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c', 'SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV'],
  ['PEM multiriga', '-----BEGIN ' + 'PRIVATE KEY-----\n' + MII + '\nVJTUt9Us8cKjMzEfYyjiWA4R4\n-----END ' + 'PRIVATE KEY-----', 'VJTUt9Us8cKjMzEfYyjiWA4R4'],
  ['PEM solo corpo', MII + 'VJTUt9Us8cKjMzEfYyjiWA4R4', 'VJTUt9Us8cKjMzEfYyjiWA4R4'],
  ['URL user:pass', 'https://admin:' + 'S3cr3tPassw0rd@db.example.com/x', 'S3cr3tPassw0rd'],
  ['postgres', 'postgres://app:' + 'Pg9Pass-zz77@10.0.0.5:5432/prod', 'Pg9Pass-zz77'],
  ['mongodb+srv', 'mongodb+srv://root:' + 'MongoPw_4471x@cluster0.abc.mongodb.net', 'MongoPw_4471x'],
  ['query access_token', 'https://api.example.com/v1?access_token=' + 'Zq81mmxkPLW0abcd77Hj', 'Zq81mmxkPLW0abcd77Hj'],
  ['query api_key', 'curl "https://x.io/data?api_key=' + 'Kk4n8sQ2pXz9Lm3V&x=1"', 'Kk4n8sQ2pXz9Lm3V'],
  ['base64 di una chiave', b64(`${ANT}${B}`), b64(`${ANT}${B}`).slice(10, 40)],
  ['spezzata da a capo', `${ANT}${B.slice(0, 24)}\n${B.slice(24)}`, B.slice(24)],
  ['spezzata da markdown', SK + 'ant-**api03**-' + B, B.slice(0, 30)],
  ['in blocco di codice', '```bash\nexport ANTHROPIC_API_KEY=' + ANT + B + '\n```', B.slice(0, 30)],
  ['larghezza zero', `${ANT}${B.slice(0, 10)}\u200b${B.slice(10)}`, B.slice(10, 40)],
  ['env OPENAI_API_KEY', 'OPENAI_API_KEY=' + 'Xr7Tq2LmPz9WvB4kNs8Hd3Jf', 'Xr7Tq2LmPz9WvB4kNs8Hd3Jf'],
  ['env DB_PASSWORD', 'DB_PASSWORD=' + 'hunter2Secret!', 'hunter2Secret!'],
  ['django SECRET_KEY', 'SECRET_KEY = "django-insecure-' + '9x$k2!mq@z7v#p1"', '9x$k2!mq@z7v#p1'],
  ['connessione SQL Server', 'Server=tcp:db.x.net;Database=app;User Id=sa;Password=' + 'SqlPw!9988zz;', 'SqlPw!9988zz'],
  ['cookie', 'Cookie: sessionid=' + '8f14e45fceea167a5a36dedd4bea2543; csrftoken=abc', '8f14e45fceea167a5a36dedd4bea2543'],
  ['bearer', 'Authorization: Bearer ' + 'Zm9vYmFyYmF6cXV4MTIzNDU2Nzg5MA', 'Zm9vYmFyYmF6cXV4MTIzNDU2Nzg5MA'],
  ['basic', 'Authorization: Basic ' + 'YWRtaW46UzNjcjN0UGFzc3cwcmQ=', 'YWRtaW46UzNjcjN0UGFzc3cwcmQ'],
  ['hf_', 'h' + 'f_' + B.slice(0, 34), B.slice(0, 34)],
  ['groq gsk_', 'gs' + 'k_' + B.slice(0, 48), B.slice(0, 40)],
  ['openrouter', SK + 'or-v1-' + '0123456789abcdef'.repeat(4), '0123456789abcdef0123456789abcdef'],
  ['npm_', 'np' + 'm_' + B.slice(0, 36), B.slice(0, 36)],
  ['azure AccountKey', 'DefaultEndpointsProtocol=https;AccountName=x;AccountKey=' + 'Eby8vdM02xNOcqFlqUwJPLlmEtlCDXJ1OUzFT50uSRZ6IFsuFq2UVErCz4I6tq/K1SZFPTOtr/KBHBeksoGMGw==;', 'Eby8vdM02xNOcqFlqUwJPLlmEtlCDXJ1'],
  ['telegram bot', '123456789:' + 'AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsawz', 'AAHdqTcvCH1vGWJxfSeofSAs0K5PALDsawz'],
  ['discord webhook', 'https://discord.com/api/webhooks/123456789012345678/' + 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_abcdefghijkl', 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789'],
  ['GCP json private_key', '{"type":"service_account","private_key":"-----BEGIN ' + 'PRIVATE KEY-----\\n' + 'MI' + 'IEvQIBADANBgkqhkiG9w0BAQEFAASC\\n-----END PRIVATE KEY-----\\n"}', 'MIIEvQIBADANBgkqhkiG9w0BAQEFAASC'],
  ['chiave spezzata da spazi', `${SK}ant-api03 ${B.slice(0, 24)} ${B.slice(24)}`, B.slice(0, 24)],
  ['password a parole', 'la mia password è ' + 'Tr0ub4dor&3xx', 'Tr0ub4dor&3xx'],
];
const R = 'Zt8Qp2LxW9vNc4RbY7sKm1Hd6Gf3Jj5';
export const FORME_20 = [
  ['azure SAS', 'SharedAccessSignature=sv=2022-11-02&ss=b&sig=' + 'q8ZrT4mW2xYv9KpLn3Hs7Df0', 'q8ZrT4mW2xYv9KpLn3Hs7Df0'],
  ['slack webhook', 'https://hooks.slack.com/services/' + 'T0ABCDEF12/B0ABCDEF34/Zx9Yw8Vu7Ts6Rq5Po4Nm3Lk2', 'Zx9Yw8Vu7Ts6Rq5Po4Nm3Lk2'],
  ['discordapp webhook', 'https://discordapp.com/api/webhooks/987654321098765432/' + 'Qw3Er4Ty5Ui6Op7As8Df9Gh0Jk', 'Qw3Er4Ty5Ui6Op7As8Df9Gh0Jk'],
  ['redis senza utente', 'redis://:' + 'R3disPass_x91Q@cache.local:6379', 'R3disPass_x91Q'],
  ['amqp', 'amqp://guest:' + 'Amqp-Pw-77zQ@rabbit:5672', 'Amqp-Pw-77zQ'],
  ['mysql', 'mysql://root:' + 'MyS9l-Pass@db:3306/app', 'MyS9l-Pass'],
  ['password: IT', 'Ho messo password: ' + 'Gatto-Nero-1984 e non va', 'Gatto-Nero-1984'],
  ['password is EN', 'The password is ' + 'BlueSky!2099 by the way', 'BlueSky!2099'],
  ['pwd=', 'login pwd=' + 'Qx81-zzTop', 'Qx81-zzTop'],
  ['secret=', 'secret=' + 'Kp0-Lm9-Nb8', 'Kp0-Lm9-Nb8'],
  ['token=', 'run with token=' + 'Tk7xabCDef', 'Tk7xabCDef'],
  ['api_key=', 'api_key=' + 'Ak-1234-xyzW', 'Ak-1234-xyzW'],
  ['la chiave è', 'la chiave è ' + 'Zeta-Omega-555', 'Zeta-Omega-555'],
  ['PEM corpo spezzato', 'MI' + 'IBOgIBAAJBAKj34GkxFhD90vcNLYLInFEX6Ppy1tPf9Cnzj4p4WGeKLs1Pt8Qu\nKUpRKfFLfRYC9AIKjbJTWit+CqvjWYzvQwECAwEAAQ', 'KUpRKfFLfRYC9AIKjbJTWit'],
  ['base64 lungo', 'payload ' + 'dGhpc0lzQUZha2VTZWNyZXRWYWx1ZTEyMzQ1Njc4OTBhYmNkZWY=', 'dGhpc0lzQUZha2VTZWNyZXRWYWx1ZTEy'],
  ['chiave casuale nuda', 'usa questa ' + R, R],
  ['soft hyphen e word joiner', `${ANT}${B.slice(0, 8)}\u00ad${B.slice(8, 20)}\u2060${B.slice(20)}`, B.slice(20, 44)],
  ['backtick dentro', '`' + SK + 'ant-`api03-' + B, B.slice(0, 30)],
  ['telegram in URL', 'https://api.telegram.org/bot' + '987654321:' + 'AAFq9Wz3Lp8Xv2Mn7Bt4Kc1Rd6Ys5Hj0Ge' + '/sendMessage', 'AAFq9Wz3Lp8Xv2Mn7Bt4Kc1Rd6Ys5Hj0Ge'],
  ['carattere di controllo', 'gh' + 'p_' + B.slice(0, 18) + '\u0007' + B.slice(18, 36), B.slice(18, 36)],
];
export const NORMALI = [
  'The app crashed after I clicked Send. Version 0.2.8 on Windows 11 Pro 10.0.26200.',
  "Error: Cannot find module 'C:\\Users\\mario\\AppData\\Local\\talos\\resources\\app\\node_modules\\better-sqlite3\\build\\Release\\better_sqlite3.node'",
  "TypeError: Cannot read properties of undefined (reading 'map')\n    at renderList (file:///C:/Program%20Files/TALOS/resources/app/frontend/dist/assets/index-BxQ3k9Lm.js:1:23456)\n    at processTicksAndRejections (node:internal/process/task_queues:95:5)",
  'commit 1d0a2b143e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b broke the chat',
  'session id 3f2504e0-4f89-11d3-9a0c-0305e82c3301 disappears after restart',
  'Model: anthropic/claude-opus-4-5-20251101 via openrouter',
  'Model qwen/qwen3-coder-480b-a35b-instruct:free returned 429 Too Many Requests',
  'See https://github.com/Ninozzz95/talos/issues/123 and https://github.com/Ninozzz95/talos/commit/dc70efdd8a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d',
  'npm ERR! peer dep missing: @typescript-eslint/eslint-plugin@^8.18.2',
  'getUserProfileFromCacheAsync throws when called twice',
  'MAX_CONTEXT_WINDOW_TOKENS_OVERRIDE is ignored in settings',
  'Stack: /home/luca/projects/talos/harness-ui/src/kernel/talosHarness.mjs:18733:12',
  'Installer talos-desktop-0.2.8-x64-setup.exe sha256 9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08',
  'The window title shows TALOS — Settings › Providers › OpenRouter',
  'Dopo l aggiornamento alla 0.2.8 la finestra delle impostazioni non si apre più. Ho provato a riavviare il PC due volte.',
  'requestId=req_011CTx8eGJkYq9XvWb3RzM4N from the provider',
  'chunk vendor-react.8f3a2b1c.js failed to load',
  'Image digest sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  'Windows error 0x80070005 E_ACCESSDENIED when saving',
  'electron@33.2.1 node@22.12.0 chrome 130.0.6723.137',
  'Log in C:\\Users\\Mario Rossi\\Desktop\\talos.log',
  'Il modello deepseek/deepseek-r1-distill-llama-70b si blocca a metà risposta',
  'Error in useEffectCleanupForWebSocketReconnect at line 42',
  'pnpm says node_modules/.pnpm/@babel+core@7.26.0/node_modules/@babel/core is missing',
  'The file talos-report-2026-12-16-2255.md was saved in Downloads',
  'Error ECONNREFUSED 127.0.0.1:11434 (ollama not running)',
  'fetch failed: getaddrinfo ENOTFOUND api.anthropic.com',
  'Provider: OpenAI, model gpt-4.1-mini-2025-04-14',
  'The keyboard shortcut Ctrl+Shift+P does nothing',
  'Translation missing for segnala.excerpt.tooLongBefore in English',
  'process exited with code 3221225477 (0xC0000005)',
  'Path ~/.config/talos/settings.json is never created',
  'WARN [MaxListenersExceededWarning]: Possible EventEmitter memory leak detected',
  'Docs at https://www.npmjs.com/package/@modelcontextprotocol/server-filesystem are outdated',
  'Mermaid diagram fails: graph TD; A-->B; B-->C',
  'Il token count mostra 128000/200000 anche a chat vuota',
  'My password manager autofills the wrong field',
  'at Module._compile (node:internal/modules/cjs/loader:1546:14)',
  'https://github.com/microsoft/vscode/blob/main/src/vs/workbench/contrib/terminal/browser/terminalInstance.ts#L1234',
  'x-request-id 01JFZ3K8Q2M7X9V4B6N1C5T8R2 on the failing call',
];

const prepara = (testo, extra = {}) => preparaSegnalazione({
  prodotto: 'desktop', tipo: 'bug', titolo: 'prova', estratto: [{ ruolo: 'user', testo: 'ciao' }, { ruolo: 'assistant', testo: `ecco: ${testo}` }],
  adesso: new Date(0), ...extra,
});
const visibile = (p, m) => [p.anteprima ?? '', p.url ? decodeURIComponent(p.url) : '', p.url ?? '', p.file?.testo ?? ''].some((s) => s.includes(m));
export const inChiaro = (casi) => casi.filter(([, testo, marca]) => { const p = prepara(testo); return p.stato !== 'bloccata' && visibile(p, marca); }).map(([n]) => n);

const bloccate = (casi) => casi.filter(([, testo]) => prepara(testo).stato === 'bloccata').map(([n]) => n);
test('SEGN-P3-01 le 41 forme della verifica: nessuna in chiaro, tutte oscurate (nessuna lasciata alla sola rete)', () => {
  assert.deepEqual(inChiaro(FORME_41), []);
  assert.deepEqual(bloccate(FORME_41), []);
});
test('SEGN-P3-02 le 20 forme nuove: nessuna in chiaro, nessuna bloccata (cura 2: la chiave nuda si nasconde di serie)', () => {
  assert.deepEqual(inChiaro(FORME_20), []);
  assert.deepEqual(bloccate(FORME_20), []);
});
test('SEGN-P3-03 40 segnalazioni normali: al massimo 2 falsi blocchi (anche con i percorsi tenuti)', () => {
  for (const percorsi of [false, true]) {
    const falsi = NORMALI.filter((t) => preparaSegnalazione({ prodotto: 'desktop', tipo: 'bug', titolo: 'x', descrizione: t, percorsi, adesso: new Date(0) }).stato === 'bloccata');
    assert.ok(falsi.length <= 2, `percorsi=${percorsi}: ${falsi.join(' | ')}`);
  }
  assert.equal(NORMALI.length, 40);
});
test('SEGN-P3-04 cura 3: la chiave che nessuna forma conosce non blocca e NON si nasconde: la persona la vede nell anteprima (la rete resta come misura)', () => {
  const p = preparaSegnalazione({ prodotto: 'desktop', tipo: 'bug', titolo: 'x', descrizione: `vedi ${R} qui`, adesso: new Date(0) });
  assert.equal(p.stato, 'pronta');
  assert.equal(p.anteprima.includes(R), true, 'nessun mascheramento promesso: l anteprima mostra cio che parte');
  assert.equal('pezziNascosti' in p, false);
  assert.equal(reteDiSicurezza(`a ${R}`), 2);
  assert.equal(reteDiSicurezza('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1'), -1);
  /* 24 caratteri con tre classi: il bordo della soglia */
  assert.equal(reteDiSicurezza(R.slice(0, 24)), 0);
  assert.equal(reteDiSicurezza(R.slice(0, 23)), -1);
});
test('SEGN-P3-05 esclusioni dimostrate: percorsi, URL, SHA, UUID, pacchetti, identificatori', () => {
  for (const t of ['C:/progetti/talos/harness-ui/src/kernel/talosHarness.mjs:18733:12', 'https://github.com/Ninozzz95/talos/issues/123',
    '1d0a2b143e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b', '3f2504e0-4f89-11d3-9a0c-0305e82c3301', '@typescript-eslint/eslint-plugin@8.18.2',
    'getUserProfileFromCacheAsync', 'MAX_CONTEXT_WINDOW_TOKENS_OVERRIDE', 'req_011CTx8eGJkYq9XvWb3RzM4N']) assert.equal(reteDiSicurezza(t), -1, t);
  /* le esclusioni non coprono un segreto: URL con credenziali, query lunga, percorso con un pezzo casuale */
  for (const t of [`https://u:${R}@x.io/a`, `https://x.io/a?k=${R}${R}`, `/srv/app/${R}/x`, `${R}_${R}`,
    /* nessuna esclusione si allarga: forma di UUID non esadecimale, prefisso qualsiasi, query lunga a pezzi corti, pezzi corti casuali */
    `${R.slice(0, 8)}-${R.slice(8, 12)}-${R.slice(12, 16)}-${R.slice(16, 20)}-${R.slice(20, 32)}x9Q`, `key_${R.slice(0, 24)}`,
    `https://x.io/a?${'q=1&'.repeat(15)}t=${R.slice(0, 20)}`, `${R.slice(0, 6)}-${R.slice(12, 18)}-${R.slice(24, 30)}-word`,
    `${R.slice(0, 12)}-ConfigLoaderService`]) assert.notEqual(reteDiSicurezza(t), -1, t);
});
test('SEGN-P3-06 normalizzazione PRIMA delle forme: invisibili e controlli tolti', () => {
  assert.equal(normalizzaTesto('a\u200bb\u0007c\u202ed\u00ade\tf\ng'), 'abcde\tf\ng');
});
