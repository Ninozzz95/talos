/* Lo stato del repository che il confutatore di /goal riceve. Tolto da `session-registry.mjs` per il cricchetto delle taglie,
   testo identico; `repositoryFn` (l'opzione del registro) arriva come primo argomento. */

/*
 * C-3 (owner 21/10/2026, «No, basta lo stato dal server»): lo stato del repository per il confutatore, raccolto dal server come fa Hermes
 *   coi suoi controlli (`goals.py:396-414`, fuori dalle approvazioni), senza nessun permesso nuovo al confutatore. Due voci: le modifiche
 *   non committate (git status) e i file cambiati dai commit nati DOPO l'inizio dell'obiettivo (il commit che lo precede ⇒ HEAD). Un guasto
 *   o un repository assente non fermano mai il confutatore: si parte senza, come prima. Tetto di tempo, come ogni lettura qui.
 */
/*
 * C-3, cure del 21/10/2026 sera (revisione del lotto, C3-DATA-01 / C3-SOTTO-03 / tetto):
 *   · i commit dell'obiettivo si scelgono per data del COMMITTER e solo nella cartella della sessione (`git.commitDellaCartella`):
 *     prima la data d'autore (`storia`, `%aI`) nascondeva `--date`, `--amend`, rebase e cherry-pick, e `git log HEAD` portava i
 *     soggetti dei commit di altre cartelle;
 *   · le due parti si leggono INSIEME, ognuna col suo tetto: una che scade o si guasta manca da sola, ed è detta in `incomplete`;
 *     prima uno stato scaduto buttava tutto il blocco;
 *   · senza `commitDellaCartella` (un servizio git più vecchio) la parte dei commit manca e lo si dice, mai la data d'autore.
 */
export async function statoDelRepositoryPerIlConfutatore(repositoryFn, voce, obiettivo) {
  const git = typeof repositoryFn === 'function' ? repositoryFn() : null;
  if (!git || typeof git.stato !== 'function') return null;
  const TETTO_MS = 5_000;
  const conTetto = (promessa) => Promise.race([Promise.resolve(promessa).catch(() => null),
    new Promise((r) => { const t = setTimeout(() => r(null), TETTO_MS); t.unref?.(); })]);
  const sessionId = voce.sessionId;
  const inizio = Date.parse(obiettivo?.creatoAlle ?? '');
  const leggiCommit = async () => {
    if (!Number.isFinite(inizio) || typeof git.commitDellaCartella !== 'function') return null;
    const elenco = await conTetto(git.commitDellaCartella({ sessionId, dalle: new Date(inizio).toISOString(), limite: 50 }));
    if (!Array.isArray(elenco?.commit)) return null;
    if (elenco.commit.length === 0) return { commits: [], files: [] };
    const piuVecchio = elenco.commit.at(-1);
    const fra = typeof git.modificheFra === 'function'
      ? await conTetto(git.modificheFra({ sessionId, da: piuVecchio.padri?.[0] ?? null, a: elenco.commit[0].commit })) : null;
    return {
      commits: elenco.commit.slice(0, 20).map((c) => ({ commit: c.breve, subject: c.soggetto })),
      files: Array.isArray(fra?.file) ? fra.file.slice(0, 200) : null,
      ...(elenco.altri ? { more_commits: true } : {}),
    };
  };
  try {
    const [stato, commit] = await Promise.all([conTetto(git.stato({ sessionId })), leggiCommit().catch(() => null)]);
    const repository = {};
    const incomplete = [];
    if (Array.isArray(stato?.voci)) repository.uncommitted_changes = stato.voci.slice(0, 200).map((v) => ({ path: v.percorso, status: `${v.x ?? ' '}${v.y ?? ' '}`.trim() || v.tipo }));
    else incomplete.push('uncommitted_changes');
    if (commit && commit.commits.length > 0) repository.committed_since_goal_start = commit;
    else if (!commit) incomplete.push('committed_since_goal_start');
    if (!repository.uncommitted_changes && !repository.committed_since_goal_start) return null;
    if (incomplete.length) repository.incomplete = incomplete;
    return repository;
  } catch { return null; }
}
