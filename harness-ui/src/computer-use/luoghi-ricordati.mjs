/*
 * Computer use — i luoghi di «Consenti sempre» (owner 03/11/2026, decisione 75; forma `Downloads/TALOS/computer-use/handoff/
 * FORMA-CONSENTI-SEMPRE-2026-11-03.md`, schermata del Frontend `frontend/in-corso/FORMA-LUOGHI-RICORDATI-2026-11-03.md`).
 *
 * Un file JSON nella cartella dei dati del PC, una voce `{ tipo: 'dominio' | 'app', nome, quando }` per luogo. Lo legge e lo scrive solo
 * il server: il ciclo riceve i luoghi in ingresso (`perIlCiclo`) e chiede di salvarne con la porta `ricordaLuoghi`.
 * - Si AGGIUNGE solo da una carta del compito («Consenti sempre»): nessuna rotta aggiunge. Un luogo scritto a mano salterebbe la carta
 *   senza che nessuno abbia visto il compito.
 * - Si TOGLIE da Impostazioni, uno o tutti: togliere vale subito, anche nel compito in corso (`perIlCiclo` riletto a ogni luogo).
 * - Un file illeggibile o storto vale come elenco VUOTO: nel dubbio TALOS chiede la carta, mai il contrario. Al primo salvataggio il file
 *   rotto si mette da parte (`file-rotto.mjs`) e se ne scrive uno pulito (temporaneo e rinomina, una coda sola: mai due scritture
 *   intrecciate); quello che non si legge non si riscrive.
 * - Domini in minuscolo e senza spazi; programmi col nome esatto. Al più 500 voci: oltre, si tengono le più recenti.
 */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { prontoDaRiscrivere } from '../file-rotto.mjs';
import { dominioValido, dominioCanonico, eLuogoConSchema } from './protezioni.mjs';

export const TETTO_LUOGHI = 500;
const LUNGHEZZA_NOME = 253; // il nome di dominio più lungo che il DNS ammette
const TIPI = new Set(['dominio', 'app']);

const nomeDi = (tipo, nome) => {
  if (typeof nome !== 'string') return null;
  const n = tipo === 'dominio' ? nome.trim().toLowerCase() : nome.trim();
  if (!n || n.length > LUNGHEZZA_NOME || /[\u0000-\u001f\u007f]/u.test(n)) return null;
  // secondo giro (R2): un luogo con lo schema («http://localhost», «chrome://settings») si ricorda col suo nome esatto, come lo confronta il ciclo
  if (tipo === 'dominio' && eLuogoConSchema(n)) return n;
  if (tipo === 'dominio' && !/^[\p{L}\p{N}][\p{L}\p{N}.-]*$/u.test(n)) return null;
  if (tipo === 'dominio' && dominioValido(n) === null) return null; // C10 (revisione PR19): «com», «co.uk», «github.io» non sono un sito
  // cura urgente del 27/11: lo stesso nome canonico della carta e del controllo del luogo (`dominioCanonico`), così «sempre» vale al passo dopo
  return tipo === 'dominio' ? dominioCanonico(n) : n;
};
const diritti = ['read', 'click', 'write'];
const dataValida = v => typeof v === 'string' && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === v;
const vocePulita = (v) => {
  if (!v || typeof v !== 'object' || !TIPI.has(v.tipo)) return null;
  const nome = nomeDi(v.tipo, v.nome);
  if (!nome) return null;
  const quando = typeof v.quando === 'string' && Number.isFinite(Date.parse(v.quando)) ? v.quando : null;
  const tipo = v.tipo;
  const kind = tipo === 'app' ? 'app' : 'domain';
  const base = { tipo, nome, quando, kind, scope: nome, rights: [...diritti] };
  if (Object.keys(v).every(k => ['tipo','nome','quando'].includes(k))) {
    const id = createHash('sha256').update(JSON.stringify([tipo, nome, quando])).digest('hex');
    return { ...base, id, source: 'legacy', expiresAt: null, revokedAt: null };
  }
  // Nessun campo nuovo può degradare implicitamente a un permesso v1 illimitato.
  if (Object.keys(v).length !== 10 || !['legacy','consent'].includes(v.source) || v.scope !== nome || v.kind !== kind
    || typeof v.id !== 'string' || !/^(?:[0-9a-f]{64}|[0-9a-f-]{36})$/u.test(v.id)
    || JSON.stringify(v.rights) !== JSON.stringify(diritti)
    || !(v.expiresAt === null || dataValida(v.expiresAt)) || !(v.revokedAt === null || dataValida(v.revokedAt))) return null;
  return { ...base, id: v.id, source: v.source, expiresAt: v.expiresAt, revokedAt: v.revokedAt };
};
const chiave = (v) => `${v.tipo}\u0000${v.nome}`;

/*
 * ⛔ Decisione 374 (07/11/2026): con un `custode` (`file-approvati.mjs`) i luoghi vengono dalla VERSIONE APPROVATA in memoria, mai dal
 *   file (un processo in sottofondo che aggiunge un luogo non salta la carta), e si scrivono attraverso il custode, che la aggiorna.
 */
/** @param {{ file: string, adesso?: () => number, custode?: { custodisce: Function, testo: Function, scrivi: Function } | null }} p */
export function creaRegistroLuoghi({ file, adesso = Date.now, custode = null }) {
  if (custode && !custode.custodisce(file)) throw new TypeError('The remembered places file is not kept by the given keeper.');
  let coda = Promise.resolve();
  let versione = 0;
  let scadenza = Infinity;
  const scaduta = v => v.expiresAt !== null && Date.parse(v.expiresAt) <= adesso();
  const attiva = v => !v.revokedAt && !scaduta(v);
  const ordina = voci => voci.sort((a, b) => (b.quando ?? '').localeCompare(a.quando ?? ''));
  const inCoda = (fn) => { const p = coda.then(fn, fn); coda = p.catch(() => {}); return p; };

  function verificaTermine() {
    if (adesso() >= scadenza) { versione++; scadenza = Infinity; }
  }
  function aggiornaTermine(voci) {
    verificaTermine();
    scadenza = voci.reduce((limite, v) => v.expiresAt && attiva(v)
      ? Math.min(limite, Date.parse(v.expiresAt)) : limite, Infinity);
  }
  /** Le voci e il `guasto` di quella lettura (`file-rotto.mjs`), per chi poi riscrive. Col custode è sempre null: il file lo protegge lui. */
  const leggiTutto = async () => {
    let grezzo = null;
    let guasto = null;
    try {
      const testo = custode ? custode.testo(file) : await readFile(file, 'utf8');
      try { grezzo = JSON.parse(testo); } catch { /* rotto, qui sotto */ }
      if (!Array.isArray(grezzo?.voci)) guasto = 'rotto';
    } catch (e) { if (e?.code !== 'ENOENT') guasto = e; }
    if (custode) guasto = null;
    return { voci: vociDa(grezzo), guasto };
  };
  const leggi = async () => (await leggiTutto()).voci;
  const vociDa = (grezzo) => {
    const voci = Array.isArray(grezzo?.voci) ? [...grezzo.voci, ...(Array.isArray(grezzo.revocate) ? grezzo.revocate.filter(v => v?.revokedAt) : [])] : [];
    const viste = new Map();
    for (const v of voci) { const p = vocePulita(v); if (p) viste.set(chiave(p), p); }
    const tutte = [...viste.values()];
    aggiornaTermine(tutte);
    return tutte;
  };
  const scrivi = async (voci, guasto) => {
    const revocate = voci.filter(v => v.revokedAt);
    voci = voci.filter(v => !v.revokedAt);
    const testo = JSON.stringify({ versione: 1, voci, ...(revocate.length ? { revocate } : {}) }, null, 1) + '\n';
    if (custode) await custode.scrivi(file, testo);
    else {
      prontoDaRiscrivere(file, guasto, (m) => console.warn(m));
      await mkdir(dirname(file), { recursive: true });
      const tmp = `${file}.${process.pid}.tmp`;
      await writeFile(tmp, testo, 'utf8');
      await rename(tmp, file);
    }
    aggiornaTermine(voci);
  };

  return {
    /** L'elenco per la schermata, il più recente in cima; le voci senza data in fondo. */
    generazione() {
      verificaTermine();
      return versione;
    },
    async permessi() {
      return ordina(await leggi()).map(v => ({ ...v, expired: scaduta(v) }));
    },
    revoca(id) {
      return inCoda(async () => {
        const { voci, guasto } = await leggiTutto();
        const v = voci.find(v => v.id === id && !v.revokedAt);
        if (!v) return { tolti: 0 };
        versione++;
        v.revokedAt = new Date(adesso()).toISOString();
        await scrivi(voci, guasto);
        return { tolti: 1 };
      });
    },
    async elenco() {
      const voci = await leggi();
      return { voci: ordina(voci.filter(attiva)).map(({ tipo, nome, quando }) => ({ tipo, nome, quando })) };
    },
    /** Per il ciclo: `{ domini, app }`. Un registro che non si legge dà un elenco vuoto, quindi la carta. */
    async perIlCiclo() {
      const voci = (await leggi()).filter(attiva);
      return { domini: voci.filter((v) => v.tipo === 'dominio').map((v) => v.nome), app: voci.filter((v) => v.tipo === 'app').map((v) => v.nome) };
    },
    /** Dalla porta `ricordaLuoghi` del ciclo, dopo un «Consenti sempre». Nomi storti scartati; un luogo già ricordato prende la data nuova. */
    ricorda({ domini = [], app = [], expiresAt = null } = {}) {
      return inCoda(async () => {
        const nuove = [...(Array.isArray(domini) ? domini : []).map((nome) => ({ tipo: 'dominio', nome })), ...(Array.isArray(app) ? app : []).map((nome) => ({ tipo: 'app', nome }))]
          .map((v) => vocePulita({ ...v, quando: new Date(adesso()).toISOString() })).filter(Boolean);
        if (!nuove.length) return { aggiunti: 0 };
        const { voci: lette, guasto } = await leggiTutto();
        const voci = new Map(lette.map((v) => [chiave(v), v]));
        if (expiresAt !== null && (!dataValida(expiresAt) || Date.parse(expiresAt) <= adesso())) return { aggiunti: 0 };
        for (const v of nuove) {
          voci.delete(chiave(v));
          voci.set(chiave(v), { ...v, id: randomUUID(), source: 'consent', expiresAt });
        }
        const tutte = [...voci.values()].sort((a, b) => (a.quando ?? '').localeCompare(b.quando ?? ''));
        await scrivi(tutte.slice(-TETTO_LUOGHI), guasto);
        return { aggiunti: nuove.length };
      });
    },
    togli({ tipo, nome } = {}) {
      return inCoda(async () => {
        const n = TIPI.has(tipo) ? nomeDi(tipo, nome) : null;
        if (!n) return { tolti: 0 };
        const { voci, guasto } = await leggiTutto();
        const resto = voci.filter((v) => !(v.tipo === tipo && v.nome === n));
        if (resto.length !== voci.length) { versione++; await scrivi(resto, guasto); }
        return { tolti: voci.length - resto.length };
      });
    },
    svuota() {
      return inCoda(async () => {
        const { voci, guasto } = await leggiTutto();
        versione++;
        await scrivi([], guasto);
        return { tolti: voci.length };
      });
    },
  };
}
