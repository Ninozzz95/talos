// Claude in Chrome 1.0.104 manifest.json:34,40,49 e managed_schema.json:4-9.
// TALOS apre il pannello dall'icona e tiene connessione e consensi nel percorso locale.
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {
  chrome.action.setBadgeText({ text: '!' }).catch(() => {});
});
