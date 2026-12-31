// Il file nasce esclusivamente dall'anteprima. Nessun recupero di /export
// dopo la conferma, neppure se nel frattempo è arrivato un altro messaggio.
export async function preparaCopia(id, { apiGet, tr, apriModale, scaricaTesto, document: doc }) {
  if (!id) throw new Error(tr('app.sessions.noneToExport'));
  const copia = await apiGet(`/api/v1/sessions/${encodeURIComponent(id)}/share`);
  if (copia?.schema !== 'talos.desktop.share.v1' || !Array.isArray(copia.messaggi) || !copia.messaggi.length) {
    throw new Error(tr('app.sessions.exportEmpty'));
  }
  const testo = copia.messaggi.map(({ ruolo, testo }) => {
    if (!['person', 'model'].includes(ruolo) || typeof testo !== 'string') throw new Error(tr('app.sessions.exportEmpty'));
    return [ruolo === 'person' ? tr('app.sessions.sharePerson') : 'TALOS', testo].join('\n');
  }).join('\n\n');
  const avviso = doc.createElement('p');
  avviso.textContent = tr('app.sessions.shareWarning');
  const campo = doc.createElement('textarea');
  campo.className = 'talos-textarea';
  campo.rows = 13;
  campo.spellcheck = false;
  campo.setAttribute('aria-label', tr('app.sessions.sharePreview'));
  campo.value = testo;
  const salva = doc.createElement('button');
  salva.type = 'button';
  salva.className = 'talos-button talos-button--primary';
  salva.textContent = tr('app.sessions.shareSave');
  campo.addEventListener('input', () => { salva.disabled = !campo.value.trim(); });
  const modale = apriModale(tr('app.sessions.sharePreview'), [avviso, campo, salva], { ampia: true });
  salva.addEventListener('click', () => {
    if (salva.disabled || !campo.value.trim()) return;
    scaricaTesto(campo.value, 'TALOS-chat.txt', 'text/plain;charset=utf-8');
    salva.disabled = true;
    modale.chiudi();
  });
}
