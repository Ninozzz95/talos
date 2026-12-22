/* 20/12/2026, 0.2.9: the rows of the push card about the programs of the deposit: the notice, then ONE row per key with its value, as the
   service prepared it (`git-invio-carta.mjs`). Only [label, text] pairs: `apriConfermaRun` writes them with textContent, never as HTML. */
export function righeDelProgramma(s, t) {
  if (!s?.programmaDInvio?.length) return [];
  const { voci = [], altri = 0 } = s.valoriDelProgramma ?? {};
  return [
    [t('github.sync.push.ownProgramLabel'), t('github.sync.push.ownProgram', { keys: s.programmaDInvio.join(', ') })],
    ...voci.map(({ chiave, valore }) => [chiave, valore === '' ? t('github.sync.push.ownProgramEmpty') : valore]),
    ...(altri ? [['…', t('github.sync.push.ownProgramMore', { n: altri })]] : []),
  ];
}
