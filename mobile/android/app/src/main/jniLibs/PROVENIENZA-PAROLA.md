# Provenienza del motore della PAROLA DI ATTIVAZIONE

> ⛔⛔ **Dalla 0.1.53 (riga 279, 09/12/2026) i tre modelli sono tutti nostri** —
> e stanno tutti dentro un APK firmato da Antonino Rizzo.
>
> `talos.onnx` l'abbiamo addestrato noi. `melspectrogram.onnx` ed
> `embedding_model.onnx` li abbiamo **rifatti noi dalla fonte Google
> Apache-2.0**, con uno script nel repo: prima si scaricavano dal rilascio di
> openWakeWord, che li mette sotto CC BY-NC-SA 4.0 (non commerciale).
>
> Stanno **nel repo**, perché non esiste nessun posto da cui scaricarli così.
> ⛔ Cambia DA DOVE arrivano, non SE si verificano: peso e impronta si
> controllano a OGNI compilazione, e le impronte dei vecchi file non commerciali
> fermano la build se tornano.

## ⛔ Perché questo file ha sostituito `PROVENIENZA-VOCE.md`

Il motore precedente era **sherpa-onnx** col modello
`kws-zipformer-gigaspeech-3.3M`. Non era un'ipotesi sbagliata: era un modello
che **non funziona per questo compito**, e l'abbiamo scoperto misurando.

### La misura, sul Pad il 2026-08-14

Owner: «ho cercato di fare funzionare hey TALOS ma per qualche motivo non
parte». Strumentato invece che ipotizzato, e il servizio era **innocente su
tutta la linea**:

| controllo | esito |
| --- | --- |
| servizio vivo | ✅ `isForeground=true types=0x80` (microfono) |
| libreria caricata | ✅ `Load libsherpa-onnx-jni.so … ok` |
| modello aperto | ✅ config accettata, cinque asset `kws/` nell'APK |
| microfono preso | ✅ `AudioRecord inputSource 6, 16000 Hz` |
| ciclo partito | ✅ `TalosParola: in ascolto della parola` |
| interruttore sincero | ✅ «TALOS sta aspettando «hey TALOS»» |
| **attivazioni** | ❌ **cinque tentativi, zero** |

⭐ **Il controllo che ha chiuso il caso.** Ho aperto la **dettatura** di TALOS e
ho fatto parlare le stesse casse, alla stessa distanza e allo stesso volume: il
Pad ha scritto «trova prova Questa è una prova del microfono». ⇒ Il microfono
riceve benissimo. Lo stesso suono che Google trascrive, il nostro riconoscitore
non lo sente proprio.

⛔ E i token erano tutti validi (`▁HE`=49, `▁TA`=359, `LO`=120, `S`=3): non era
nemmeno un file di parole scartato in silenzio.

### E non siamo i primi

sherpa-onnx, [issue #2678](https://github.com/k2-fsa/sherpa-onnx/issues/2678),
ottobre 2025: col modello **cinese** oltre il **90%** di attivazioni, col
`kws-zipformer-gigaspeech` **inglese** — il nostro — **meno del 10%**. Aperta,
senza risposta.

⇒ La causa è **il modello**, non l'integrazione. Un riconoscitore a trasduttore
deve produrre acusticamente una sequenza di token BPE inglesi: «TALOS» detto da
un italiano non li produce.

## Come è fatto adesso: tre modelli in fila

È lo schema che usano i prodotti veri (Home Assistant), e ha una proprietà che
il trasduttore non aveva: **la parola non si scrive, si addestra**.

```
audio 80 ms (1280 campioni, 16 kHz)
   │
   ├─► melspectrogram.onnx     →  8 fotogrammi × 32 bande
   │      (finestra: ultimi 1760 campioni = 1280 + 3 salti da 160)
   │      (trasformazione: x/10 + 2)
   │
   ├─► embedding_model.onnx    →  1 vettore da 96, dagli ultimi 76 fotogrammi
   │      (Google `speech_embedding`, congelato)
   │
   └─► classificatore          →  1 punteggio, dagli ultimi 16 vettori (~2 s)
```

⛔ **I campioni entrano come int16 SCRITTI IN FLOAT, non normalizzati.** Il
modello mel è stato addestrato su valori nell'intervallo ±32768; dividerli per
32768 — che è quello che faceva il codice di sherpa, e che è l'istinto di
chiunque — dà uno spettro completamente diverso e nessuna attivazione, senza
nessun errore.

⛔ **I nomi dei tensori si leggono dalla sessione**, non si scrivono qui: i
modelli di openWakeWord chiamano l'ingresso del classificatore `x.1`, quelli
addestrati con `livekit-wakeword` lo chiamano `embeddings`. Leggerli a runtime
è ciò che permette di sostituire il classificatore senza toccare il codice.

## I file, e con che impronta

⛔⛔ **Riga 279 (09/12/2026): mel ed embedding sono nostri, rifatti dalla fonte
Google Apache-2.0.** Fino alla 0.1.52 si scaricavano dal rilascio
[openWakeWord v0.5.1](https://github.com/dscripka/openWakeWord/releases/tag/v0.5.1),
il cui README (sezione License) dice che **tutti i modelli pre-addestrati
inclusi** sono CC BY-NC-SA 4.0, non commerciale.

| file nell'APK | sorgente nel repo | byte | impronta SHA-256 |
| --- | --- | --- | --- |
| `parola/melspectrogram.onnx` | `src/main/parola/melspectrogram.onnx` | 1086693 | `90df9140b45d2c6e166da3d0413302bfc3acf1dd29f945a538d7cdc781a5f635` |
| `parola/embedding_model.onnx` | `src/main/parola/embedding_model.onnx` | 1354760 | `0d76632b229f734a186f8b530b6c7efaec744479eee555ea198f36283b69990a` |

### Da dove vengono

- **La fonte**: `google/speech-embedding`, TensorFlow1, versione 1, pubblicato
  da Google su Kaggle con **licenza Apache 2.0** (campo `licenseName` della
  pagina, <https://www.kaggle.com/models/google/speech-embedding>; è il modulo
  che prima stava a `tfhub.dev/google/speech_embedding/1`). Archivio scaricato
  da `https://www.kaggle.com/api/v1/models/google/speech-embedding/tensorFlow1/speech-embedding/1/download`,
  1.336.273 byte, sha256 `0f626c42009c1eb916401b7b2800229a211e43100115bc591b9afbf1b60da27f`
  (fissato nello script: un archivio diverso lo ferma).
- **Lo script**: `mobile/scripts/parola/rifai_modelli_parola.py`, versioni in
  `mobile/scripts/parola/requirements.txt` (Python 3.12). Rifatto due volte,
  una con uno scaricamento nuovo: stesse due impronte, byte per byte.
- **`embedding_model.onnx`** è il grafo di Google tradotto operazione per
  operazione: pesi, statistiche di batch norm, padding, pooling e le due
  costanti d'attivazione (0,2 e -0,4) si leggono dal SavedModel e dal
  checkpoint di Google, niente è scritto a mano. Lo script lo confronta col
  grafo TensorFlow di Google su 64 ingressi casuali: differenza massima
  **4,96e-5**.
- **⛔ UNA differenza voluta dal grafo di Google**: Google ha una ReLU subito
  dopo la prima convoluzione (`ZeroMeanConv2d/Relu`, prima di `BatchNorm`).
  L'embedding di openWakeWord non ce l'ha, e su quello è stato addestrato
  `talos.onnx` (livekit-wakeword `cdb82b8` usa gli stessi due file). Senza la
  ReLU il nostro embedding coincide **bit per bit** col vecchio; con la ReLU
  le decisioni cambiano (misura qui sotto). Lo script la toglie per
  impostazione (`--relu-iniziale togli`), e `--relu-iniziale tieni` dà il
  grafo Google tale e quale: serve il giorno in cui si riaddestra la parola.
- **`melspectrogram.onnx`** non ha pesi appresi: è lo spettro log-mel che
  l'embedding si aspetta, **calcolato da formule** coi parametri che la scheda
  di Google dichiara (finestra 25 ms = 400 campioni, passo 10 ms = 160, FFT da
  512, 32 bande mel fra 60 e 3800 Hz): Hann periodica centrata, potenza, filtri
  mel di Slaney normalizzati per area, `10·log10` con pavimento 1e-10 e 80 dB
  di gamma. Ingresso `input` (lotto, campioni), uscita (lotto, 1, fotogrammi, 32),
  come prima: `x/10 + 2` resta in `TalosOrecchio.kt`.

### ⭐ La misura, prima di sostituire (09/12/2026)

Tolleranza dichiarata **prima** di misurare: mel ed embedding con differenza
massima ≤ 1e-3 e media ≤ 1e-4 sugli stessi ingressi, punteggio di
`talos.onnx` ≤ 1e-3, e al punto di lavoro dell'app (soglia 0,50, tre punteggi
di fila) veri positivi e falsi allarmi **identici clip per clip**.

Il banco: 732 frasi dalla sintesi vocale di Windows
(`mobile/scripts/parola/banco_sintetico.ps1`; quattro voci, tre ritmi, tre
toni; 360 con «talos», 372 senza, comprese Carlos, talco, tavolo, Atlas, hey
Jarvis), nessuna registrazione di una persona. Ogni frase in tre versioni
(com'è, 12 dB più bassa, rumore bianco a 10 dB di SNR): 1.080 positive e 1.116
negative, più un flusso continuo di 1.787 s con tutte le negative. La catena è
quella del telefono, riga per riga (`mobile/scripts/parola/confronta_modelli_parola.py`).

| | vecchi (openWakeWord) | nuovi, senza ReLU (spediti) | nuovi, con ReLU (non spediti) |
| --- | --- | --- | --- |
| mel, differenza massima / media | — | 1,9e-6 / 6,0e-9 | 1,9e-6 / 6,0e-9 |
| embedding, differenza massima / media | — | **0 / 0** | 29,1 / 1,41 |
| punteggio, differenza massima | — | 1,5e-6 | 0,555 |
| veri positivi (su 1.080) | 121 | **121** | 113 |
| falsi allarmi (su 1.116) | 10 | **10** | 7 |
| attivazioni nel flusso di 1.787 s | 3 | **3** | 2 |
| decisioni ribaltate | — | **0** | 21 |

⇒ **Senza ReLU i numeri restano uguali: entrano nella 0.1.53.** Con la ReLU
no: sarebbe una versione a parte, col riaddestramento di `talos.onnx` e la
prova sul Pad.

⛔ I veri positivi sono bassi (11%) perché le voci di Windows non sono quelle
su cui la parola è addestrata: il banco serve a confrontare vecchio e nuovo,
non a misurare la parola. Quella si misura sul Pad.

### ⛔⛔ Le impronte vietate

I file di openWakeWord sotto CC BY-NC-SA 4.0 che sono passati da qui. Se una di
queste impronte torna — dichiarata nella scheda, scaricata o commessa —
`preparaOrecchioParola` ferma la build, e
`mobile/tests/unit/build/parolaSenzaModelliNc.test.ts` fallisce.

| impronta SHA-256 vietata | file | licenza |
| --- | --- | --- |
| `ba2b0e0f8b7b875369a2c89cb13360ff53bac436f2895cced9f479fa65eb176f` | openWakeWord v0.5.1 `melspectrogram.onnx`, 1.087.958 byte | CC BY-NC-SA 4.0 |
| `70d164290c1d095d1d4ee149bc5e00543250a7316b59f31d056cff7bd3075c1f` | openWakeWord v0.5.1 `embedding_model.onnx`, 1.326.578 byte | CC BY-NC-SA 4.0 |
| `94a13cfe60075b132f6a472e7e462e8123ee70861bc3fb58434a73712ee0d2cb` | openWakeWord v0.5.1 `hey_jarvis_v0.1.onnx`, 1.271.370 byte | CC BY-NC-SA 4.0 |

⛔ `hey_jarvis.onnx` è USCITO dall'APK il 01/10/2026 (owner). L'app non lo
apriva mai: era il banco di prova con cui si distingue «il montaggio è rotto»
da «il nostro modello non sente». Per quel confronto si scarica a mano, solo
sul PC, da https://github.com/dscripka/openWakeWord/releases/download/v0.5.1/hey_jarvis_v0.1.onnx
— e mai nell'APK: la sua impronta è qui sopra.

## ⭐⭐⭐ IL NOSTRO: `talos.onnx`, addestrato il 2026-08-15

### ⛔⛔ RIPULITO il 2026-08-15: dentro c'era il PC di chi l'ha addestrato

Preparando la repo alla pubblicazione, cercando dati personali fra i file
tracciati:

    Binary file mobile/android/app/src/main/parola/talos.onnx matches

Dentro il modello, cinque volte, il percorso completo della cartella di chi lo
ha addestrato — nome utente compreso (qui riscritto, per non rifare l'errore
mentre lo si racconta):

    C:\Users\<nome utente>\AppData\Local\Temp\...\parola-gpu\venv\...

Sono le `pkg.torch.onnx.stack_trace` che PyTorch incorpora nell'export per
aiutare chi fa debug. ⛔ E non e' un documento interno: e' un file che finisce
**dentro l'APK**, in mano a chiunque installi TALOS.

⇒ Tolte **260 annotazioni** `pkg.torch.onnx`. E la pulizia si e' pagata da
sola: **88.712 byte in meno** nell'APK.

⛔ La prova prima di sostituire: gli stessi otto file audio dati al modello
vecchio e al nuovo, differenza massima **0.000000000**. Non e' «sembra uguale»:
e' lo stesso identico modello, senza il nome di una persona dentro.

    977.654 byte  ea76e9c1...   <- prima
    888.942 byte  a9a997b2...   <- dopo


⛔ Questo **non si scarica**: l'abbiamo addestrato noi, non esiste nessun URL da
cui prenderlo, e senza di lui l'APK non ha la parola di attivazione. Sta nel
repo — l'unica eccezione alla regola «niente binari» in questa scheda — e il
cancello lo verifica **con la stessa severità** degli altri: peso e impronta.

| file nell'APK | sorgente nel repo | byte | impronta SHA-256 |
| --- | --- | --- | --- |
| `parola/talos.onnx` | `src/main/parola/talos.onnx` | 888942 | `a9a997b288814146dd6db8f10c0f7046e6c1d158c794b371544d62acde84d759` |

### Come è nato, coi numeri

Addestrato con [`livekit-wakeword`](https://github.com/livekit/livekit-wakeword)
(Apache-2.0) su una Radeon RX 9070 XT, **PyTorch ROCm su Windows**
(`torch 2.9.1+rocm7.2.1`, gfx1201) — senza WSL, che su questa macchina non
espone le librerie ROCm.

Versione nelle Note legali (N1-bis, 25/10/2026): `livekit-wakeword` non ha un
tag per la versione usata, quindi si mostra il commit fissato del testo della
licenza, `cdb82b8` (`livekit/livekit-wakeword@cdb82b8ebc179b216e1c5bf360dbdc1ccd5288f2`,
`scripts/licenze-native/fonti.json`).

```
20.000 clip positive + 20.000 negative + 4.800 di sfondo (più i test)
generate  349,7 min      ← 5,8 ore, ed è il 90% del tempo
augment    10,3 min
train      37,1 min      100.000 passi, peso dei negativi 4.000
export      0,1 min
```

### ⛔ I due punti di lavoro, misurati — e nessuno è «100%»

```
soglia 0,50 →  Recall 88,2%   FPPH 0,53   AUT 0,0038
soglia 0,89 →  Recall 74,8%   FPPH 0,00   ← ottimale calcolata da `train`
```

Cioè: a 0,50 ti sente 88 volte su 100 ma si apre da sola circa **ogni due ore**;
a 0,89 non si apre **mai** da sola ma ti perde **una volta su quattro**.

⇒ Montata prima la **0,89**, poi **scesa a 0,50 il 2026-08-15**: in stanza
l'owner ha misurato **2 attivazioni su 10**, cioè un recall reale del ~20% dove
il laboratorio ne prometteva 74,8. La soglia alta era la causa più diretta.

⛔ Il prezzo è dichiarato: **FPPH 0,53**, una falsa apertura ogni due ore circa.
È un passo intermedio: le altre leve — guadagno adattivo prima del mel, VAD in
AND, e clip attenuate in addestramento (la libreria **non** varia il volume:
`AugmentationConfig` ha solo rumore e riverbero) — servono a riprendersi quei
falsi senza rialzare la soglia. Piano completo in
`docs/superpowers/research/2026-08-15-hey-talos-iper-preciso.md`.

⛔ E lo 0,5 di prima era un **prestito** da openWakeWord, non una misura: valeva
finché il classificatore era il loro.

### Se si riaddestra

La leva è il numero di campioni, e il collo è `generate`: **20,8 clip/minuto**
misurate (col lotto TTS a 50 — il lotto a 256 è più LENTO, 15,6). Raddoppiare i
campioni vuol dire un'altra notte.

## ⛔ Perché in casa c'era «hey jarvis» prima di «hey TALOS»

Perché **la catena si prova prima della parola**. Un classificatore già
addestrato e pubblicato è l'unico modo di sapere se il montaggio su Android è
giusto senza che un fallimento possa essere colpa del nostro addestramento. Se
«hey jarvis» scatta sul Pad, la catena è sana e resta solo da addestrare la
nostra parola; se non scatta, il guasto è qui e l'avremmo scoperto **prima** di
spendere una notte ad addestrare.

⇒ `hey_jarvis.onnx` era un **banco di prova**, non la funzione. Ha scattato sul
Pad, quindi la catena era sana — e il 2026-08-15 `talos.onnx` ne ha preso il
posto. ⛔ Dal 01/10/2026 non è più nell'APK (CC BY-NC-SA 4.0): se la nostra
parola un giorno non sentisse, si scarica a mano sul PC per lo stesso confronto
(vedi «Le impronte vietate»).

## ⛔ Il conto, misurato — e COSTA, non guadagna

Una versione precedente di questa scheda diceva che l'APK sarebbe calato. Era
**falso**, e scritto prima di misurare. I numeri veri, dagli APK compilati:

| | prima (sherpa) | adesso (ONNX) |
| --- | --- | --- |
| libreria nativa, estratta | 23,6 MB | **30,6 MB** (`libonnxruntime.so`) |
| libreria nativa, nell'APK | 23,6 MB (non compressa) | 12,5 MB compressi |
| modelli | 5,50 MB | 3,51 MB |
| **APK intero** | **44,2 MB** | **56,7 MB** |

⇒ **+12,5 MB.** Il runtime ONNX generico porta tutti gli operatori e tutti i
motori d'esecuzione di Android, e noi ne usiamo una manciata.

### Come si recupera, quando varrà la pena

ONNX Runtime documenta la compilazione **minimale**: si estrae l'elenco degli
operatori usati dai nostri tre modelli e si costruisce una libreria che contiene
solo quelli. Chi lo fa riporta librerie da 3-5 MB — cioè meno di sherpa, non di
più.

⛔ Non si fa adesso, e la ragione è la stessa che ha ordinato tutto il resto:
**prima si prova che la parola funziona**. Ottimizzare un motore che potrebbe
ancora non andare bene è lavoro speso su un'ipotesi. E vale la regola
dell'owner: non si azzoppa l'app per far tornare un numero — se il numero e la
funzione litigano, si tiene la funzione e si alza il tetto.

## Licenza

- `melspectrogram.onnx` ed `embedding_model.onnx`: **Apache-2.0**. L'embedding
  porta i pesi di `google/speech-embedding` (Google, Apache 2.0 su Kaggle); il
  mel non ha pesi ed è calcolato da formule dal nostro script. Nessun byte
  viene dai file di openWakeWord: lo script non li legge, li usa solo
  `confronta_modelli_parola.py` per la misura.
- `talos.onnx`: nostro, **AGPL-3.0-only** come TALOS (owner, 13/09/2026; la
  vecchia dichiarazione Apache vale solo per le copie già concesse). Addestrato
  con [`livekit-wakeword`](https://github.com/livekit/livekit-wakeword), che è
  Apache-2.0.
- openWakeWord: il **codice** è Apache-2.0 (David Scripka) e la catena del
  telefono ne segue lo schema; i suoi **modelli pre-addestrati** sono
  CC BY-NC-SA 4.0 (README, sezione License) e dalla 0.1.53 nessuno è
  nell'APK.

Storia: il 01/10/2026 l'owner ha deciso di rifarli dalla fonte Google
Apache-2.0 «dopo la release»; il 08/12/2026, nella 0.1.53 solo se il
riconoscimento resta uguale. È rimasto uguale (misura sopra): riga 279.
