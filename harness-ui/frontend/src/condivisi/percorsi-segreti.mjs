/* GENERATED from harness-ui/src/percorsi-segreti.mjs by harness-ui/scripts/genera-copie-segnalazione.mjs. Do not edit: regenerate. sha256:036b42e452d446acf3037e849c2c241725a26c8f5ce7a4c5ffe05dda6895ab5e */
/**
 * I percorsi dei file segreti: l'elenco e la lettura del nome, senza `node:*`, così li usano uguali la politica dei percorsi
 * (`path-policy.mjs`, dove sta il perché di ogni voce) e lo schermo (`risultato-per-lo-schermo.mjs`, copiato nella pagina).
 */
export const PERCORSI_SEGRETI = Object.freeze({
  cartelle: Object.freeze(['.ssh', '.aws', '.gnupg', '.password-store', 'keyrings']),
  fileInCartella: Object.freeze({
    '.docker': Object.freeze(['config.json']),
    '.kube': Object.freeze(['config']),
  }),
  // ⛔ `.provider-runtime.json` è il file dove TALOS custodisce le chiavi dei fornitori
  //   (`provider-credential-store.mjs`, `runtimeFile`): sta già in `FILE_DI_CONTROLLO.file`
  //   qui sopra, ma quella lista guarda le SCRITTURE del modello — non `shell` né `leggi`.
  //   Le due liste dicono due cose diverse sullo stesso file, e vanno tenute entrambe.
  // ⛔ 08/10/2026 (F-S-001, «come Hermes»): `.envrc` — il file di direnv, che esporta variabili d'ambiente e quindi segreti;
  //   Hermes lo blocca in lettura con le varianti di `.env` (`agent/file_safety.py:332-334`, clone 65ad529). Qui mancava.
  /* ⛔ 09/10/2026 (stress test della 0.5.0; owner «Insieme stretto (Consigliata)»): `secrets.json` usciva nella ricerca e si leggeva
     senza domanda. Nessun concorrente ha una lista generale (Hermes protegge solo i suoi file, `agent/file_safety.py`; Claude Code
     propone `Read(./secrets/**)` e `Read(./config/credentials.json)` come regole da scrivere, docs «Settings»): qui l'insieme
     stretto e NOMI ESATTI — `secrets.*` nei quattro formati di configurazione, `.secrets`, `credentials.json` (il segreto OAuth
     di Google) — più le chiavi di account di servizio (`SERVICE_ACCOUNT` qui sotto). `secrets.example.json` e `secret_manager.py`
     restano pubblici. */
  nomiFile: Object.freeze(['.netrc', '_netrc', '.npmrc', '.pypirc', '.pgpass', '.git-credentials', '.provider-runtime.json', '.envrc',
    'secrets.json', 'secrets.yaml', 'secrets.yml', 'secrets.toml', '.secrets', 'credentials.json']),
  prefissiNome: Object.freeze(['id_rsa', 'id_ed25519', 'id_ecdsa', 'id_dsa']),
  estensioni: Object.freeze(['.pem', '.key', '.p12', '.pfx', '.jks', '.keystore', '.ppk']),
  esenzioni: Object.freeze(['.pub', '.example', '.sample', '.template', '.dist']),
  /*
   * ⛔ Le esenzioni che valgono ANCHE dentro una cartella dichiarata segreta, E anche contro il
   * CONFINE (l'unico posto in tutto il file dove un'esenzione scavalca il secondo innesco). È
   * una sola, e per una ragione precisa: `~/.ssh/id_rsa.pub` è una chiave PUBBLICA — si incolla
   * in un pannello di deploy, si stampa a schermo, ed è una delle cose che si chiedono più
   * spesso dentro `~/.ssh`. Chiedere lì insegna a rispondere sì senza leggere, e la volta che
   * conta (`id_rsa`, senza `.pub`) la persona clicca sì per abitudine.
   * ⛔ Solo per il FILE, mai per la cartella: `ls ~/.ssh` resta un segreto — elenca anche ciò
   *   che pubblico non è.
   * ⛔ Le altre quattro NON valgono dentro una cartella segreta né contro il confine:
   *   `credenziali.sample` dentro `~/.aws` è un file che qualcuno ha chiamato così, non una
   *   convenzione pubblica.
   * ⛔ 17/09: questa riga è nata INERTE sul proprio esempio — l'esenzione c'era per la classe e
   *   il confine chiedeva lo stesso. Un'esenzione che non esenta il caso che il suo commento
   *   cita non è un'esenzione: è una frase. Curata, e provata su entrambi gli inneschi.
   */
  esenzioniOvunque: Object.freeze(['.pub']),
  // Il portachiavi del sistema, nei tre sistemi operativi: si nomina per percorso…
  coppiePortachiavi: Object.freeze([['library', 'keychains'], ['microsoft', 'credentials'], ['microsoft', 'vault']]),
  // …oppure per il comando che lo apre. ⛔ Deliberatamente CORTO e non ambiguo: `security` da
  //   solo è una parola comune, quindi entra solo con il suo sottocomando vero.
  comandiPortachiavi: Object.freeze(['cmdkey', 'vaultcmd', 'secret-tool']),
  frasiPortachiavi: Object.freeze([/\bsecurity\s+(?:find-generic-password|find-internet-password|dump-keychain)\b/i]),
});

/** I segmenti veri di un percorso: via i vuoti, via `.` e `..` (che non sono nomi). */
/*
 * ⛔ K1 dello stress test della CLI 0.6.7 (16/10/2026, S1): `leggi ".env::$DATA"` leggeva il `.env` SENZA chiedere, anche in v1 —
 *   lo stream alternato di NTFS (`nome:stream`, `::$DATA`, `:Zone.Identifier`) apre lo STESSO file, ma il nome finale non era più
 *   `.env` e la classe del segreto non scattava. Il rifiuto degli ADS di `validateCandidate` non sta sulla strada della lettura.
 *   ⇒ La classe si decide sul nome SENZA lo stream: ogni segmento perde ciò che segue il primo `:`, tranne la lettera di un disco
 *   (`C:`). Vale per leggi, elenca, cerca e la shell, che passano tutti da qui: una grammatica sola.
 */
export function segmentiDi(normalizzato) {
  return normalizzato.split('/')
    /* ⛔ K1, revisione mia (16/10/2026): `C:.env` è un percorso RELATIVO AL DISCO (il `.env` della cartella corrente di C:) e prima
       della cura chiedeva; tagliare tutto dopo il primo `:` lo riduceva a `C` e non chiedeva più. ⇒ Nel PRIMO segmento la lettera
       del disco si stacca prima, e lo stream si toglie dal resto: `C:.env::$DATA` → `C:`, `.env`. */
    .flatMap((s, i) => {
      const disco = i === 0 ? (/^[A-Za-z]:/u.exec(s)?.[0] ?? '') : '';
      return [disco, s.slice(disco.length).replace(/:.*$/su, '')];
    })
    .filter((s) => s !== '' && s !== '.' && s !== '..');
}

/*
 * ⛔ 14/10/2026, owner (regola unica per desktop e CLI): «I file con .example, .sample o .template si leggono senza chiedere, ma se
 *   dentro c'è qualcosa che sembra una chiave vera, TALOS chiede lo stesso.» Due parti:
 *   1. l'esenzione di esempio vale anche IN MEZZO al nome, prima dell'estensione: `service-account.example.json` finiva in `.json`,
 *      `SERVICE_ACCOUNT` lo prendeva e si chiedeva (il falso positivo dello stress test della CLI 0.5.x);
 *   2. il CONTENUTO di un file esente per nome si guarda (`esempioConUnaChiave` qui sotto): una chiave vera incollata in
 *      `.env.example` passava senza domanda.
 *   `.pub` resta solo in fondo al nome (`id_rsa.pub.bak` non è una chiave pubblica per convenzione), e le cartelle segrete non
 *   cambiano: lì vale solo `esenzioniOvunque`.
 */
const ESENZIONI_DI_ESEMPIO = Object.freeze(['.example', '.sample', '.template', '.dist']);
/* ⛔ REV-ESEMPI-01 (revisione del bugfixer, 14/10/2026): «in mezzo al nome» esentava anche `.env.sample.production`,
   `.env.example.local`, `server.dist.pem`, `id_rsa.template.bak`, che prima erano segreti per nome. Il segno in mezzo vale solo se
   DOPO viene un formato di dati (`service-account.example.json`, `app.sample.yaml`): lì il file è la forma d'esempio di un file di
   configurazione. Dopo un nome di ambiente, una chiave o un ripiego, il file resta quello che il nome dice.
   ⛔ `env` è fra i formati di dati apposta (nota di Nino2): `prod.example.env` è la forma d'esempio di un file `.env`, quindi esente
   per nome — ma il suo CONTENUTO si guarda come per ogni esempio, e una chiave vera dentro fa chiedere lo stesso. Non contraddice
   la riga sopra: lì il segno sta prima di un nome di ambiente (`.env.sample.production`), qui prima del formato. */
const FORMATI_DI_DATI = /^(?:json|jsonc|json5|ya?ml|toml|ini|cfg|conf|config|properties|xml|txt|env)$/u;
export function eEsempioPerNome(base) {
  const b = base.toLowerCase();
  if (ESENZIONI_DI_ESEMPIO.some((e) => b.endsWith(e))) return true;
  const inMezzo = /\.(?:example|sample|template|dist)\.([a-z0-9]+)$/u.exec(b);
  return inMezzo !== null && FORMATI_DI_DATI.test(inMezzo[1]);
}
function eEsente(base) {
  return PERCORSI_SEGRETI.esenzioni.some((e) => base.endsWith(e)) || eEsempioPerNome(base);
}

/** Il NOME finale, da solo, dice che è un segreto? (`.env`, `.env.local`, `prod.env`, `id_rsa`, `*.pem`…) */
function eNomeSegreto(base) {
  const b = base.toLowerCase();
  if (b === '') return false;
  if (eEsente(b)) return false;
  if (b === '.env' || b.startsWith('.env.') || b.endsWith('.env')) return true;
  if (PERCORSI_SEGRETI.nomiFile.includes(b)) return true;
  if (PERCORSI_SEGRETI.prefissiNome.some((p) => b.startsWith(p))) return true;
  if (PERCORSI_SEGRETI.estensioni.some((e) => b.endsWith(e))) return true;
  if (SERVICE_ACCOUNT.test(b)) return true;
  return false;
}
/* La chiave JSON di un account di servizio (Google Cloud la scarica come `<progetto>-<id>.json`, e la si rinomina quasi sempre
   `service-account*.json`): un nome che dice «service account» e finisce in `.json`. */
const SERVICE_ACCOUNT = /service[-_]?account[^/]*\.json$/u;

/** La classe di un percorso già diviso in segmenti: `segreto`, `portachiavi` o `null`. */
export function classeDeiSegmenti(segmenti) {
  const bassi = segmenti.map((s) => s.toLowerCase());
  const pubblicoOvunque = PERCORSI_SEGRETI.esenzioniOvunque.some((e) => bassi[bassi.length - 1].endsWith(e));
  if (!pubblicoOvunque && bassi.some((s) => PERCORSI_SEGRETI.cartelle.includes(s))) return 'segreto';
  for (const [primo, secondo] of PERCORSI_SEGRETI.coppiePortachiavi) {
    for (let i = 0; i + 1 < bassi.length; i += 1) if (bassi[i] === primo && bassi[i + 1] === secondo) return 'portachiavi';
  }
  const base = segmenti[segmenti.length - 1];
  const cartelle = bassi.slice(0, -1);
  for (const [cartella, nomi] of Object.entries(PERCORSI_SEGRETI.fileInCartella)) {
    if (cartelle.includes(cartella) && nomi.includes(base.toLowerCase())) return 'segreto';
  }
  if (eNomeSegreto(base)) return 'segreto';
  if (PERCORSI_SEGRETI.comandiPortachiavi.includes(base.toLowerCase())) return 'portachiavi';
  return null;
}

/**
 * Il risultato di un attrezzo su questo file si copre con la maschera piena? Un testo solo, senza disco: le forme di Windows contano
 * sempre, la home non serve (`~/.ssh/x` ha già il suo segmento). Alla classe si aggiungono tre parole nel nome del file.
 */
const PAROLE_DA_COPRIRE = Object.freeze(['secret', 'password', 'credentials']);
const SPAZIO_DEI_NOMI = /^(?:\/\/[?.]\/|\/\?\?\/)/u;
/*
 * 0.2.10: the 8.3 short name of a secret (`ENV~1`, `CREDEN~1.JSO`), from its form only: here there is no disk. Windows keeps the first
 * letters of the name without its initial dot, `~`, a number, and three letters of the extension. Left out, said: the form with the hash
 * (two letters and four hexadecimal digits, from the fifth name alike on).
 */
const NOMI_DA_ACCORCIARE = Object.freeze([PERCORSI_SEGRETI.cartelle, Object.entries(PERCORSI_SEGRETI.fileInCartella).flat(2), PERCORSI_SEGRETI.nomiFile, PERCORSI_SEGRETI.prefissiNome].flat());
function nomeDaCorto(segmento) {
  const [, radice, cifre, estensione = ''] = /^([^~.\s]{1,6})~(\d{1,6})(?:\.([^.~\s]{1,3}))?$/u.exec(segmento.toLowerCase()) ?? [];
  if (radice === undefined) return segmento;
  if (radice === 'env') return estensione === '' ? '.env' : `.env.${estensione}`;
  return NOMI_DA_ACCORCIARE.find((nome) => {
    const [, inizio = '', fine = ''] = /^\.?([^.]+)(?:\.(.+))?$/u.exec(nome) ?? [];
    return inizio.slice(0, Math.min(6, 7 - cifre.length)) === radice && fine.slice(0, 3) === estensione;
  }) ?? segmento;
}
export function percorsoDaCoprire(percorso) {
  const pulito = String(percorso).trim().replace(/^["'`]+|["'`]+$/gu, '').replaceAll('\\', '/').replace(/^([A-Za-z]):\/{2,}/u, '$1:/');
  if (pulito.includes('://') && !SPAZIO_DEI_NOMI.test(pulito)) return false;
  const segmenti = segmentiDi(pulito).map(nomeDaCorto);
  if (segmenti.length === 0) return false;
  const nome = segmenti.at(-1).toLowerCase();
  return classeDeiSegmenti(segmenti) !== null || PAROLE_DA_COPRIRE.some((p) => nome.includes(p));
}
