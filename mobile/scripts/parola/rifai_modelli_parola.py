"""Rebuild the two front models of the wake word from Apache-2.0 sources only.

Row 279 (owner, 01/10 and 08/12/2026): `melspectrogram.onnx` and
`embedding_model.onnx` came from the openWakeWord v0.5.1 release, whose README
puts every included model under CC BY-NC-SA 4.0 (non-commercial). This script
makes both files again WITHOUT reading those two files:

* `embedding_model.onnx` is a one-to-one translation of Google's own graph,
  `google/speech-embedding` (TensorFlow1, version 1), published by Google on
  Kaggle under Apache 2.0. Weights, batch-norm statistics, paddings, pooling
  and the two activation constants are all read from Google's SavedModel and
  checkpoint; nothing is typed in by hand.

  ONE deliberate difference, and it is the default (`--relu-iniziale togli`):
  Google's graph has a ReLU right after the first convolution
  (`ZeroMeanConv2d/Relu`, before `BatchNorm`). The embedding every
  openWakeWord-style classifier was trained on, ours (`talos.onnx`, trained
  with livekit-wakeword at cdb82b8) included, does NOT have it. Measured on
  09/12/2026 with confronta_modelli_parola.py (2196 synthetic clips): with
  the ReLU the embeddings move by 1.41 on average (max 29.1) and 21 decisions
  flip (true positives 121 -> 113, false alarms 10 -> 7); without it the
  embeddings are bit-identical to the old file and no decision flips.
  `--relu-iniziale tieni` builds Google's graph as is, for a future
  retraining of talos.onnx.
* `melspectrogram.onnx` holds no learned weight. It is the fixed log-mel
  frontend that the embedding expects, rebuilt here from formulas with the
  parameters that Google's model card documents (25 ms window = 400 samples,
  10 ms step = 160, 512-point FFT, 32 mel bins, 60-3800 Hz), Slaney mel
  filters, power spectrum, 10*log10 with a floor of 1e-10 and an 80 dB range.
  Input/output layout is the one the app already uses:
  `input` (batch, samples) -> (batch, 1, frames, 32); the app then applies
  `x/10 + 2` (TalosOrecchio.kt), unchanged.

Usage (Python 3.12, packages pinned in requirements.txt):

    python -I rifai_modelli_parola.py --scarica <empty dir> --uscita <dir>

`--scarica` downloads the Google archive from Kaggle into the given directory
and verifies its SHA-256 before anything reads it. `--archivio <file>` uses an
archive already on disk (same check). The archive is opened with the tarfile
`data` filter (no links, no absolute paths), and nothing in it is executed:
the SavedModel is parsed as a protobuf and the checkpoint is read as data.

At the end the script checks its own embedding against Google's TensorFlow
graph on random log-mel inputs and stops if the two differ by more than 1e-4.
With `togli` the TensorFlow side is run with the ReLU's output fed with its
own input, so the check covers every other op of Google's graph.
"""

from __future__ import annotations

import argparse
import hashlib
import io
import os
import sys
import tarfile
import tempfile
import urllib.request
from pathlib import Path

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper

FONTE_URL = (
    "https://www.kaggle.com/api/v1/models/google/speech-embedding/"
    "tensorFlow1/speech-embedding/1/download"
)
FONTE_PAGINA = "https://www.kaggle.com/models/google/speech-embedding"
FONTE_SHA256 = "0f626c42009c1eb916401b7b2800229a211e43100115bc591b9afbf1b60da27f"
FONTE_BYTE = 1336273

OPSET = 13
IR_VERSION = 7
PRODUTTORE = "talos-rifai-modelli-parola"

# Google model card (Kaggle, google/speech-embedding): 25 ms window, 10 ms
# step, 32 mel bins between 60 and 3800 Hz, 16 kHz audio.
FREQUENZA = 16000
FINESTRA = 400
PASSO = 160
FFT = 512
BANDE = 32
F_MIN = 60.0
F_MAX = 3800.0
MINIMO = 1e-10
GAMMA_DB = 80.0

USCITA_EMBEDDING = "Conv_18/Conv2D"
RELU_INIZIALE = "ZeroMeanConv2d/Relu"


def sha256(dati: bytes) -> str:
    return hashlib.sha256(dati).hexdigest()


# ----------------------------------------------------------------------------
# The Google archive
# ----------------------------------------------------------------------------

def scarica(cartella: Path) -> Path:
    cartella.mkdir(parents=True, exist_ok=True)
    if any(cartella.iterdir()):
        raise SystemExit(f"{cartella} non e' vuota: lo scaricamento vuole una cartella nuova")
    destinazione = cartella / "speech-embedding-tensorflow1-v1.tar.gz"
    richiesta = urllib.request.Request(FONTE_URL, headers={"User-Agent": "talos-build"})
    with urllib.request.urlopen(richiesta, timeout=120) as risposta:
        destinazione.write_bytes(risposta.read())
    return destinazione


def apri_archivio(archivio: Path, dove: Path) -> Path:
    dati = archivio.read_bytes()
    if len(dati) != FONTE_BYTE or sha256(dati) != FONTE_SHA256:
        raise SystemExit(
            f"Archivio Google diverso da quello verificato: {len(dati)} byte, sha256 {sha256(dati)}\n"
            f"atteso {FONTE_BYTE} byte, sha256 {FONTE_SHA256}"
        )
    with tarfile.open(fileobj=io.BytesIO(dati), mode="r:gz") as tar:
        tar.extractall(dove, filter="data")
    if not (dove / "saved_model.pb").exists():
        raise SystemExit("saved_model.pb mancante nell'archivio")
    return dove


# ----------------------------------------------------------------------------
# melspectrogram.onnx: formulas only
# ----------------------------------------------------------------------------

def _hz_in_mel(f):
    # Slaney mel scale (linear below 1 kHz, logarithmic above).
    f = np.asanyarray(f, dtype=np.float64)
    passo_lineare = 200.0 / 3
    mel_soglia = 1000.0 / passo_lineare
    passo_log = np.log(6.4) / 27.0
    return np.where(
        f >= 1000.0,
        mel_soglia + np.log(np.maximum(f, 1e-10) / 1000.0) / passo_log,
        f / passo_lineare,
    )


def _mel_in_hz(m):
    m = np.asanyarray(m, dtype=np.float64)
    passo_lineare = 200.0 / 3
    mel_soglia = 1000.0 / passo_lineare
    passo_log = np.log(6.4) / 27.0
    return np.where(m >= mel_soglia, 1000.0 * np.exp(passo_log * (m - mel_soglia)), passo_lineare * m)


def filtri_mel() -> np.ndarray:
    """(FFT/2+1, BANDE) triangular Slaney filters, area-normalised."""
    frequenze = np.linspace(0, FREQUENZA / 2, 1 + FFT // 2)
    punti = _mel_in_hz(np.linspace(_hz_in_mel(F_MIN), _hz_in_mel(F_MAX), BANDE + 2))
    larghezze = np.diff(punti)
    rampe = punti[:, None] - frequenze[None, :]
    pesi = np.zeros((BANDE, len(frequenze)))
    for i in range(BANDE):
        sale = -rampe[i] / larghezze[i]
        scende = rampe[i + 2] / larghezze[i + 1]
        pesi[i] = np.maximum(0, np.minimum(sale, scende))
    pesi *= (2.0 / (punti[2:BANDE + 2] - punti[:BANDE]))[:, None]
    return pesi.T.astype(np.float32)


def nuclei_dft() -> tuple[np.ndarray, np.ndarray]:
    """Real and imaginary DFT rows times a periodic Hann window of FINESTRA
    samples, centred in FFT samples: (FFT/2+1, 1, FFT) each."""
    n = np.arange(FINESTRA)
    hann = 0.5 - 0.5 * np.cos(2 * np.pi * n / FINESTRA)
    finestra = np.zeros(FFT)
    inizio = (FFT - FINESTRA) // 2
    finestra[inizio:inizio + FINESTRA] = hann
    k = np.arange(FFT // 2 + 1)[:, None]
    t = np.arange(FFT)[None, :]
    reale = np.cos(2 * np.pi * k * t / FFT) * finestra
    immaginaria = -np.sin(2 * np.pi * k * t / FFT) * finestra
    return reale[:, None, :].astype(np.float32), immaginaria[:, None, :].astype(np.float32)


def costruisci_mel() -> onnx.ModelProto:
    reale, immaginaria = nuclei_dft()
    iniziali = [
        numpy_helper.from_array(reale, "dft_reale"),
        numpy_helper.from_array(immaginaria, "dft_immaginaria"),
        numpy_helper.from_array(filtri_mel(), "filtri_mel"),
        numpy_helper.from_array(np.array([1], dtype=np.int64), "asse_1"),
        numpy_helper.from_array(np.array(MINIMO, dtype=np.float32), "minimo"),
        numpy_helper.from_array(np.array(10.0, dtype=np.float32), "dieci"),
        numpy_helper.from_array(np.array(np.log(10.0), dtype=np.float32), "ln_dieci"),
        numpy_helper.from_array(np.array(GAMMA_DB, dtype=np.float32), "gamma_db"),
    ]
    nodi = [
        helper.make_node("Unsqueeze", ["input", "asse_1"], ["segnale"]),
        helper.make_node("Conv", ["segnale", "dft_reale"], ["re"], kernel_shape=[FFT], strides=[PASSO], pads=[0, 0]),
        helper.make_node("Conv", ["segnale", "dft_immaginaria"], ["im"], kernel_shape=[FFT], strides=[PASSO], pads=[0, 0]),
        helper.make_node("Unsqueeze", ["re", "asse_1"], ["re4"]),
        helper.make_node("Unsqueeze", ["im", "asse_1"], ["im4"]),
        helper.make_node("Transpose", ["re4"], ["re_t"], perm=[0, 1, 3, 2]),
        helper.make_node("Transpose", ["im4"], ["im_t"], perm=[0, 1, 3, 2]),
        helper.make_node("Mul", ["re_t", "re_t"], ["re2"]),
        helper.make_node("Mul", ["im_t", "im_t"], ["im2"]),
        helper.make_node("Add", ["re2", "im2"], ["potenza"]),
        helper.make_node("MatMul", ["potenza", "filtri_mel"], ["mel"]),
        helper.make_node("Max", ["mel", "minimo"], ["mel_pavimento"]),
        helper.make_node("Log", ["mel_pavimento"], ["ln_mel"]),
        helper.make_node("Mul", ["ln_mel", "dieci"], ["dieci_ln"]),
        helper.make_node("Div", ["dieci_ln", "ln_dieci"], ["db"]),
        helper.make_node("ReduceMax", ["db"], ["db_massimo"], keepdims=0),
        helper.make_node("Sub", ["db_massimo", "gamma_db"], ["db_soglia"]),
        helper.make_node("Max", ["db", "db_soglia"], ["output"]),
    ]
    grafo = helper.make_graph(
        nodi,
        "talos_log_mel",
        [helper.make_tensor_value_info("input", TensorProto.FLOAT, ["batch", "samples"])],
        [helper.make_tensor_value_info("output", TensorProto.FLOAT, ["batch", 1, "frames", BANDE])],
        iniziali,
    )
    return _modello(grafo, "Log-mel frontend for google/speech-embedding (formulas only, no learned weights).")


# ----------------------------------------------------------------------------
# embedding_model.onnx: Google's graph, translated op by op
# ----------------------------------------------------------------------------

PREFISSO = "embeddings_apply_default/MudpuppyLite/"


def _pulito(nome: str) -> str:
    return nome.lstrip("^").split(":")[0]


class Grafo:
    def __init__(self, modulo: Path):
        import tensorflow as tf
        from tensorflow.core.protobuf import saved_model_pb2

        self.tf = tf
        sm = saved_model_pb2.SavedModel()
        sm.ParseFromString((modulo / "saved_model.pb").read_bytes())
        # The inference graph is the one with the empty tag set; {"train"}
        # puts batch norm in training mode (Google's model card).
        scelti = [m for m in sm.meta_graphs if list(m.meta_info_def.tags) == []]
        if len(scelti) != 1:
            raise SystemExit("meta-grafo d'inferenza non trovato")
        self.nodi = {n.name: n for n in scelti[0].graph_def.node}
        self.ordine = [n.name for n in scelti[0].graph_def.node]
        self.punto = tf.train.load_checkpoint(str(modulo / "variables" / "variables"))

    def valore(self, nome: str) -> np.ndarray:
        """Value of a tensor that does not depend on the audio."""
        n = self.nodi[_pulito(nome)]
        if n.op == "Const":
            return self.tf.make_ndarray(n.attr["value"].tensor)
        if n.op in ("ReadVariableOp", "Identity"):
            return self.valore(n.input[0])
        if n.op == "VarHandleOp":
            return self.punto.get_tensor(n.name)
        if n.op == "Mean":
            assi = tuple(int(a) for a in np.atleast_1d(self.valore(n.input[1])))
            return np.mean(self.valore(n.input[0]), axis=assi, keepdims=bool(n.attr["keep_dims"].b))
        if n.op == "Sub":
            return self.valore(n.input[0]) - self.valore(n.input[1])
        raise SystemExit(f"costante di tipo non previsto: {n.op} {n.name}")

    def cammino(self, inizio: str, fine: str) -> list[str]:
        """Nodes that depend on `inizio` and that `fine` depends on, in graph order."""
        antenati, coda = set(), [fine]
        while coda:
            x = coda.pop()
            if x in antenati:
                continue
            antenati.add(x)
            coda.extend(_pulito(i) for i in self.nodi[x].input)
        consumatori: dict[str, list[str]] = {}
        for nome in self.ordine:
            for i in self.nodi[nome].input:
                consumatori.setdefault(_pulito(i), []).append(nome)
        discendenti, coda = set(), [inizio]
        while coda:
            x = coda.pop()
            if x in discendenti:
                continue
            discendenti.add(x)
            coda.extend(consumatori.get(x, []))
        scelti = antenati & discendenti
        scelti.discard(inizio)
        return [n for n in self.ordine if n in scelti]


def costruisci_embedding(modulo: Path, togli_relu: bool) -> onnx.ModelProto:
    g = Grafo(modulo)
    inizio = PREFISSO + "ExpandDims"  # (batch, frames, 32, 1): the app's input
    fine = PREFISSO + USCITA_EMBEDDING
    cammino = g.cammino(inizio, fine)

    nodi = [helper.make_node("Transpose", ["input_1"], ["nchw_" + inizio], perm=[0, 3, 1, 2])]
    iniziali: list[onnx.TensorProto] = []
    sul_cammino = set(cammino) | {inizio}

    def ingresso(nome: str) -> str:
        return "nchw_" + _pulito(nome)

    def costante(nome: str, valore: np.ndarray) -> str:
        iniziali.append(numpy_helper.from_array(np.ascontiguousarray(valore), nome))
        return nome

    tradotti: dict[str, int] = {}
    for nome in cammino:
        n = g.nodi[nome]
        corto = nome[len(PREFISSO):] if nome.startswith(PREFISSO) else nome
        dati = [i for i in n.input if not i.startswith("^") and _pulito(i) in sul_cammino]
        altri = [i for i in n.input if not i.startswith("^") and _pulito(i) not in sul_cammino]
        uscita = "nchw_" + nome
        tradotti[n.op] = tradotti.get(n.op, 0) + 1
        if n.op in ("Identity", "ReadVariableOp") and len(dati) == 1:
            nodi.append(helper.make_node("Identity", [ingresso(dati[0])], [uscita]))
        elif n.op == "Pad":
            p = g.valore(altri[0]).astype(np.int64)  # NHWC (4, 2)
            nchw = p[[0, 3, 1, 2]]
            pads = np.concatenate([nchw[:, 0], nchw[:, 1]])
            nodi.append(helper.make_node(
                "Pad", [ingresso(dati[0]), costante(corto + "/pads", pads)], [uscita], mode="constant"))
        elif n.op == "Conv2D":
            if n.attr["data_format"].s not in (b"", b"NHWC"):
                raise SystemExit(f"{nome}: formato {n.attr['data_format'].s}")
            pesi = g.valore(altri[0]).astype(np.float32)  # HWIO
            kh, kw = int(pesi.shape[0]), int(pesi.shape[1])
            passi = list(n.attr["strides"].list.i)
            if passi != [1, 1, 1, 1] or list(n.attr["dilations"].list.i) not in ([], [1, 1, 1, 1]):
                raise SystemExit(f"{nome}: passi o dilatazioni non previsti")
            if n.attr["padding"].s == b"VALID":
                pads = [0, 0, 0, 0]
            elif n.attr["padding"].s == b"SAME":
                ph, pw = kh - 1, kw - 1
                pads = [ph // 2, pw // 2, ph - ph // 2, pw - pw // 2]
            else:
                raise SystemExit(f"{nome}: padding {n.attr['padding'].s}")
            nodi.append(helper.make_node(
                "Conv", [ingresso(dati[0]), costante(corto + "/pesi", pesi.transpose(3, 2, 0, 1))], [uscita],
                kernel_shape=[kh, kw], pads=pads, strides=[1, 1]))
        elif n.op == "Relu":
            if corto != RELU_INIZIALE:
                raise SystemExit(f"ReLU non prevista: {nome}")
            # See the module docstring: the classifier was trained without it.
            tipo = "Identity" if togli_relu else "Relu"
            nodi.append(helper.make_node(tipo, [ingresso(dati[0])], [uscita]))
        elif n.op == "FusedBatchNormV3":
            if n.attr["is_training"].b:
                raise SystemExit(f"{nome}: batch norm in addestramento")
            nomi = ["scala", "spostamento", "media", "varianza"]
            valori = [costante(f"{corto}/{nomi[k]}", g.valore(n.input[k + 1]).astype(np.float32)) for k in range(4)]
            nodi.append(helper.make_node(
                "BatchNormalization", [ingresso(dati[0]), *valori], [uscita], epsilon=n.attr["epsilon"].f))
        elif n.op in ("Mul", "Maximum"):
            tipo = "Mul" if n.op == "Mul" else "Max"
            parti = []
            for i in n.input:
                if _pulito(i) in sul_cammino:
                    parti.append(ingresso(i))
                else:
                    parti.append(costante(corto + "/" + _pulito(i).split("/")[-1],
                                          np.asarray(g.valore(i), dtype=np.float32)))
            nodi.append(helper.make_node(tipo, parti, [uscita]))
        elif n.op == "MaxPool":
            k = list(n.attr["ksize"].list.i)
            s = list(n.attr["strides"].list.i)
            if k[0] != 1 or k[3] != 1 or s[0] != 1 or s[3] != 1:
                raise SystemExit(f"{nome}: pool non spaziale")
            # TensorFlow SAME puts the odd padding at the end: SAME_UPPER.
            # Padded cells never win a max in either runtime.
            riempimento = {b"VALID": "VALID", b"SAME": "SAME_UPPER"}.get(n.attr["padding"].s)
            if riempimento is None:
                raise SystemExit(f"{nome}: padding {n.attr['padding'].s}")
            nodi.append(helper.make_node(
                "MaxPool", [ingresso(dati[0])], [uscita], kernel_shape=k[1:3], strides=s[1:3],
                auto_pad=riempimento))
        else:
            raise SystemExit(f"operazione non prevista sul cammino: {n.op} {nome}")

    nodi.append(helper.make_node("Transpose", [ingresso(fine)], ["embedding"], perm=[0, 2, 3, 1]))
    grafo = helper.make_graph(
        nodi,
        "google_speech_embedding_v1",
        [helper.make_tensor_value_info("input_1", TensorProto.FLOAT, ["batch", 76, BANDE, 1])],
        [helper.make_tensor_value_info("embedding", TensorProto.FLOAT, ["batch", 1, 1, 96])],
        iniziali,
    )
    print("tradotte:", dict(sorted(tradotti.items())), "relu iniziale:", "tolta" if togli_relu else "tenuta")
    nota = " The ReLU after the first convolution is left out, as in the embedding our classifier was trained on." \
        if togli_relu else ""
    return _modello(grafo, "google/speech-embedding v1 (Apache-2.0), translated op by op from Google's SavedModel." + nota)


def _modello(grafo, descrizione: str) -> onnx.ModelProto:
    m = helper.make_model(grafo, opset_imports=[helper.make_opsetid("", OPSET)], producer_name=PRODUTTORE)
    m.ir_version = IR_VERSION
    m.doc_string = descrizione
    onnx.checker.check_model(m, full_check=True)
    return m


def verifica_con_google(modulo: Path, embedding: onnx.ModelProto, togli_relu: bool) -> float:
    """Our ONNX against Google's TensorFlow graph, fed at the same point."""
    import onnxruntime as ort
    import tensorflow as tf

    tf.compat.v1.disable_eager_execution()
    rng = np.random.default_rng(279)
    # Log-mel values in the range the frontend produces (x/10 + 2 of dB).
    ingressi = rng.uniform(-6.0, 4.0, size=(64, 76, BANDE)).astype(np.float32)
    g = tf.Graph()
    with g.as_default(), tf.compat.v1.Session(graph=g) as s:
        tf.compat.v1.saved_model.loader.load(s, [], str(modulo))
        dati = {"Squeeze:0": ingressi}
        if togli_relu:
            # Google's graph with the ReLU's output fed with its own input.
            prima = s.run(PREFISSO + "ZeroMeanConv2d/Conv2D:0", dati)
            dati[PREFISSO + RELU_INIZIALE + ":0"] = prima
        google = s.run(PREFISSO + USCITA_EMBEDDING + ":0", dati)
    sessione = ort.InferenceSession(embedding.SerializeToString(), providers=["CPUExecutionProvider"])
    nostro = sessione.run(None, {"input_1": ingressi[..., None]})[0]
    differenza = float(np.abs(google - nostro).max())
    print(f"embedding contro il grafo TensorFlow di Google: forma {nostro.shape}, differenza massima {differenza:.3e}")
    if google.shape != nostro.shape or differenza > 1e-4:
        raise SystemExit("la traduzione non coincide col grafo di Google")
    return differenza


def main() -> None:
    p = argparse.ArgumentParser()
    q = p.add_mutually_exclusive_group(required=True)
    q.add_argument("--scarica", type=Path, help="cartella nuova e vuota dove scaricare l'archivio Google")
    q.add_argument("--archivio", type=Path, help="archivio Google gia' scaricato")
    p.add_argument("--uscita", type=Path, required=True)
    p.add_argument("--relu-iniziale", choices=["togli", "tieni"], default="togli",
                   help="togli (predefinito): come l'embedding su cui e' addestrato talos.onnx; tieni: il grafo Google tale e quale")
    p.add_argument("--senza-verifica", action="store_true", help="salta il confronto col grafo TensorFlow")
    a = p.parse_args()

    togli = a.relu_iniziale == "togli"
    archivio = scarica(a.scarica) if a.scarica else a.archivio
    a.uscita.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as t:
        modulo = apri_archivio(archivio, Path(t))
        embedding = costruisci_embedding(modulo, togli)
        if not a.senza_verifica:
            verifica_con_google(modulo, embedding, togli)
    mel = costruisci_mel()
    for nome, modello in (("melspectrogram.onnx", mel), ("embedding_model.onnx", embedding)):
        dati = modello.SerializeToString()
        (a.uscita / nome).write_bytes(dati)
        print(f"{nome}\t{len(dati)} byte\tsha256 {sha256(dati)}")


if __name__ == "__main__":
    os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "3")
    sys.exit(main())
