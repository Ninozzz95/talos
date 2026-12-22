/*
 * G1 A2b (13/12/2026) — AGENT PROFILES `agents/*.md`: a named sub-agent with a purpose, a model, its tools, an effort and its own
 *   instructions, that the parent can call by name in `delega_sottotask` (`agente`).
 *   - Two folders: the person's (outside any repository) and the project's (`<project>/.talos/agents`), the project winning on equal
 *     names, like Claude Code (`CHANGELOG.md:7867`, `:11561`: agents in `~/.claude/agents` and `.claude/agents`) and pi
 *     (`packages/coding-agent/examples/extensions/subagent/agents.ts:10-18`: `scope` user|project|both).
 *   - The project folder is read ONLY when the folder is trusted: a cloned repository cannot bring its own agents in silently (pi
 *     `index.ts:672-695` asks before running project agents); untrusted ⇒ ignored, with one warning in the data.
 *   - A profile can only RESTRICT (Codex `codex-rs/core/src/agent/role.rs:1-4`: roles «only narrow» the parent's configuration):
 *     the accepted fields are name, description, model, tools, effort and the body; permissions, commands, keys, hooks, MCP servers
 *     or anything else are DROPPED with a warning; the tools are intersected with the parent's (`attrezziDelProfilo`).
 *   - A malformed file is skipped with its reason and never stops the session (Claude Code `CHANGELOG.md:6511`).
 *   - Paths never leave the two folders: only regular `.md` files directly inside them; a symbolic link (even to inside) is skipped.
 */
import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { percorsoVero } from './vero-percorso.mjs'; // cura 029: the 8.3 short names expanded, never invented
import path from 'node:path';

import { SFORZI_DELEGA } from './delegation-contract.mjs';

const NOME_VALIDO = /^[a-z0-9][a-z0-9-]{0,39}$/u;
const CHIAVI_AMMESSE = new Set(['name', 'description', 'model', 'agent', 'tools', 'effort']);
const NOMI_RISERVATI = new Set(['talos']);
const MASSIMO_BYTE = 64 * 1024;
const MASSIMO_PROFILI = 32;
const MASSIMO_DESCRIZIONE = 300;
const MASSIMO_ISTRUZIONI = 16_000;
const ATTREZZO_VALIDO = /^[A-Za-z0-9_.:-]{1,64}$/u;

/** The tools of a profile: never more than the parent's. `chiesti` null ⇒ the parent's; `delDelPadre` null ⇒ the parent has no list. */
export function attrezziDelProfilo(chiesti, delPadre) {
  if (!Array.isArray(chiesti)) return Array.isArray(delPadre) ? [...delPadre] : null;
  if (!Array.isArray(delPadre)) return [...chiesti];
  const ammessi = new Set(delPadre);
  return chiesti.filter((nome) => ammessi.has(nome));
}

/** `--- … ---` + body ⇒ `{ campi: [[chiave, valore]], corpo }`, or `null` without a frontmatter. Only `key: value` and `- item` lines. */
function leggiTestata(testo) {
  const righe = String(testo).replace(/^﻿/u, '').split(/\r?\n/u);
  if (righe[0]?.trim() !== '---') return null;
  const fine = righe.findIndex((r, i) => i > 0 && r.trim() === '---');
  if (fine < 0) return null;
  const campi = [];
  for (const riga of righe.slice(1, fine)) {
    if (!riga.trim() || riga.trimStart().startsWith('#')) continue;
    const voce = /^\s+-\s*(.*)$/u.exec(riga);
    if (voce && campi.length) {
      const ultimo = campi[campi.length - 1];
      ultimo[1] = Array.isArray(ultimo[1]) ? [...ultimo[1], voce[1].trim()] : (ultimo[1] === '' ? [voce[1].trim()] : ultimo[1]);
      continue;
    }
    const coppia = /^([A-Za-z_][A-Za-z0-9_-]*)\s*:\s*(.*)$/u.exec(riga);
    if (!coppia) return null;
    campi.push([coppia[1], coppia[2].trim()]);
  }
  return { campi, corpo: righe.slice(fine + 1).join('\n').trim() };
}
const senzaVirgolette = (v) => (typeof v === 'string' ? v.replace(/^(['"])(.*)\1$/u, '$2').trim() : v);
function listaAttrezzi(valore) {
  if (Array.isArray(valore)) return valore.map(senzaVirgolette).filter(Boolean);
  const testo = String(valore ?? '').trim();
  const interno = /^\[(.*)\]$/u.exec(testo);
  return (interno ? interno[1] : testo).split(',').map((v) => senzaVirgolette(v.trim())).filter(Boolean);
}

/** One file ⇒ `{ profilo }` or `{ errore }` (and `scartate`: keys dropped). */
function leggiProfilo(testo, origine) {
  const testata = leggiTestata(testo);
  if (!testata) return { errore: 'no frontmatter: the file must start with --- and the fields, then ---' };
  const valori = new Map();
  const scartate = [];
  for (const [chiave, valore] of testata.campi) {
    if (CHIAVI_AMMESSE.has(chiave)) valori.set(chiave === 'agent' ? 'model' : chiave, valore);
    else if (!scartate.includes(chiave)) scartate.push(chiave);
  }
  const nome = senzaVirgolette(valori.get('name'));
  if (typeof nome !== 'string' || !NOME_VALIDO.test(nome)) return { errore: 'the name must be lowercase letters, digits and dashes (at most 40)' };
  if (NOMI_RISERVATI.has(nome)) return { errore: `the name "${nome}" is reserved` };
  const descrizione = senzaVirgolette(valori.get('description'));
  if (typeof descrizione !== 'string' || !descrizione) return { errore: 'the description is missing: it tells the parent what the agent is for' };
  const modello = senzaVirgolette(valori.get('model'));
  if (modello !== undefined && (typeof modello !== 'string' || modello.length > 200)) return { errore: 'the model must be one name' };
  const sforzo = senzaVirgolette(valori.get('effort'));
  if (sforzo !== undefined && sforzo !== '' && !SFORZI_DELEGA.includes(sforzo)) return { errore: `the effort must be one of ${SFORZI_DELEGA.join(', ')}` };
  let attrezzi = null;
  if (valori.has('tools')) {
    attrezzi = [...new Set(listaAttrezzi(valori.get('tools')))];
    if (attrezzi.length > 64 || attrezzi.some((a) => !ATTREZZO_VALIDO.test(a))) return { errore: 'the tools must be a list of tool names' };
  }
  return {
    scartate,
    profilo: {
      nome, descrizione: descrizione.slice(0, MASSIMO_DESCRIZIONE), modello: modello || null, attrezzi,
      sforzo: sforzo || null, istruzioni: testata.corpo.slice(0, MASSIMO_ISTRUZIONI), origine,
    },
  };
}

function leggiCartella(cartella, origine, avvisi) {
  if (typeof cartella !== 'string' || !cartella) return [];
  let radice;
  let voci;
  try {
    radice = percorsoVero(cartella);
    voci = readdirSync(radice, { withFileTypes: true });
  } catch { return []; } // a missing folder is not an error
  const profili = [];
  for (const voce of voci.sort((a, b) => a.name.localeCompare(b.name))) {
    if (!voce.name.toLowerCase().endsWith('.md')) continue;
    const file = path.join(radice, voce.name);
    try {
      const info = lstatSync(file);
      if (info.isSymbolicLink()) { avvisi.push({ file: voce.name, motivo: 'a symbolic link is never followed: copy the profile into the folder' }); continue; }
      if (!info.isFile()) continue;
      if (path.dirname(percorsoVero(file, { seNonSiProva: 'errore' })) !== radice) { avvisi.push({ file: voce.name, motivo: 'the file is a link to outside the folder' }); continue; }
      if (info.size > MASSIMO_BYTE) { avvisi.push({ file: voce.name, motivo: `the file is larger than ${MASSIMO_BYTE / 1024} KB` }); continue; }
      const letto = leggiProfilo(readFileSync(file, 'utf8'), origine);
      if (letto.errore) { avvisi.push({ file: voce.name, motivo: letto.errore }); continue; }
      if (letto.scartate.length) {
        avvisi.push({ file: voce.name, motivo: `ignored fields (a profile can only restrict): ${letto.scartate.join(', ')}` });
      }
      profili.push(letto.profilo);
    } catch (rotto) {
      avvisi.push({ file: voce.name, motivo: `the file cannot be read: ${rotto?.code ?? 'error'}` });
    }
  }
  return profili;
}

/**
 * The profiles the parent can name. `progettoFidato` must be `true` for the project folder to be read. ⇒ `{ profili, avvisi }`,
 * the project winning on equal names; never throws.
 */
export function caricaProfiliAgenti({ cartellaUtente = null, cartellaProgetto = null, progettoFidato = false, idRiservati = [] } = {}) {
  const avvisi = [];
  const perNome = new Map();
  const riservati = new Set(idRiservati);
  const metti = (p, file) => {
    if (riservati.has(p.nome)) { avvisi.push({ file, motivo: `the name "${p.nome}" is already an agent` }); return; }
    perNome.set(p.nome, p);
  };
  for (const p of leggiCartella(cartellaUtente, 'utente', avvisi)) metti(p, `${p.nome}.md`);
  if (typeof cartellaProgetto === 'string' && cartellaProgetto) {
    if (progettoFidato === true) {
      for (const p of leggiCartella(cartellaProgetto, 'progetto', avvisi)) metti(p, `${p.nome}.md`);
    } else {
      let ci = false;
      try { ci = readdirSync(cartellaProgetto).some((n) => n.toLowerCase().endsWith('.md')); } catch { /* no folder */ }
      if (ci) avvisi.push({ file: path.basename(cartellaProgetto), motivo: 'the project folder is not trusted: its agent profiles are ignored' });
    }
  }
  const profili = [...perNome.values()].slice(0, MASSIMO_PROFILI);
  if (perNome.size > MASSIMO_PROFILI) avvisi.push({ file: '', motivo: `only the first ${MASSIMO_PROFILI} profiles are used` });
  return { profili, avvisi };
}
