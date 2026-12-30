// Qualità dal vivo della riga 55 (S1-a): le 20 domande fisse sul riassunto finale, da capo contro incrementale.
// Uso: node qualita-dal-vivo.mjs --adattatore <file.mjs>   (dal vivo, lo lancia il Desktop)
//      node qualita-dal-vivo.mjs --finto                   (a secco, senza rete: prova solo il giro)
// L'adattatore esporta: summarize(request) -> { text, finishReason, usage }, rispondi({ domanda, summary }) -> stringa,
// e se vuole sessionModel ({ provider, model, windowTokens, responseReserve, safetyMarginTokens }).
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { corriBanco, riassuntoreFinto, SESSION_MODEL } from './banco.mjs';

const qui = dirname(fileURLToPath(import.meta.url));

export function voto(risposta, { attese, vietate = [] }) {
  const testo = String(risposta).toLowerCase();
  return attese.every(p => testo.includes(p.toLowerCase())) && !vietate.some(p => testo.includes(p.toLowerCase()));
}

const rispostaFinta = async ({ summary }) => JSON.stringify(summary);

export async function qualita({ summarize, rispondi, sessionModel = SESSION_MODEL }) {
  const { domande } = JSON.parse(await readFile(join(qui, 'domande-20.json'), 'utf8'));
  const esiti = {};
  for (const modo of ['prima', 'dopo']) {
    const { compattazioni } = await corriBanco({ modo, summarize, sessionModel });
    const ultimo = compattazioni.at(-1);
    const righe = [];
    for (const d of domande) righe.push({ id: d.id, ok: ultimo.summary ? voto(await rispondi({ domanda: d.domanda, summary: ultimo.summary }), d) : false });
    esiti[modo] = { giusti: righe.filter(r => r.ok).length, totale: domande.length, sbagliate: righe.filter(r => !r.ok).map(r => r.id),
      token: compattazioni.map(c => c.ingresso), modi: compattazioni.map(c => c.modoUsato), stati: compattazioni.map(c => c.stato) };
  }
  return esiti;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const argomenti = process.argv.slice(2);
  const dove = argomenti.indexOf('--adattatore');
  let adattatore;
  if (argomenti.includes('--finto')) adattatore = { summarize: riassuntoreFinto, rispondi: rispostaFinta };
  else if (dove >= 0 && argomenti[dove + 1]) adattatore = await import(pathToFileURL(resolve(argomenti[dove + 1])).href);
  else { console.error('uso: node qualita-dal-vivo.mjs --adattatore <file.mjs> | --finto'); process.exit(2); }
  const esiti = await qualita({ summarize: adattatore.summarize, rispondi: adattatore.rispondi ?? rispostaFinta, sessionModel: adattatore.sessionModel ?? SESSION_MODEL });
  for (const [modo, e] of Object.entries(esiti)) console.log(`${modo}: ${e.giusti}/${e.totale} giuste | sbagliate ${e.sbagliate.join(',') || '-'} | token ${e.token.join('/')} | modi ${e.modi.join('/')} | stati ${e.stati.join('/')}`);
  const calo = esiti.prima.giusti - esiti.dopo.giusti;
  console.log(calo > 0 ? `CALO: l'incrementale perde ${calo} risposte` : 'PARI O MEGLIO: nessun calo dell\'incrementale');
  process.exitCode = calo > 0 ? 1 : 0;
}
