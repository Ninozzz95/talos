"""Old front models against new ones, with our classifier, on the same audio (row 279).

It runs the chain exactly as TalosOrecchio.kt and TalosParola.kt do on the
phone: blocks of 1280 samples divided by 32768, 480 samples of tail, mel on
1760 samples then x/10 + 2, a store of 76 mel frames born full of ones, 16
embeddings, the classifier, and the word believed after 3 scores in a row at
or above 0.5 (TalosConfermaParola), with a reset after each activation.

Two chains run side by side on every clip, one with the old pair of front
models and one with the new pair, both with the same `talos.onnx`.

Measured:
1. numbers: mel (after x/10 + 2) of the two mel models on the same windows;
   embedding of the two embedding models on the same 76-frame store (the old
   chain's); classifier score of the old chain against a shadow chain with
   the new models that follows the old one window by window and reset by reset;
2. recognition: for each clip, whether the word is heard (positives = true
   positives, negatives = false alarms), old against new, clip by clip; plus
   one long stream of all the negative clips back to back, counting
   activations.

Each clip gets three versions: as synthesised, 12 dB quieter, and with white
noise at 10 dB SNR (fixed seed). Before each clip, 1.5 s of very low noise so
the 16-embedding history is full when the speech starts; 1 s after.

Usage:
    python -I confronta_modelli_parola.py --banco <bench dir> \
        --vecchi <dir with old melspectrogram.onnx + embedding_model.onnx> \
        --nuovi <dir with new ones> --parola <talos.onnx> [--json out.json]
"""

from __future__ import annotations

import argparse
import json
import sys
import wave
from pathlib import Path

import numpy as np
import onnxruntime as ort

BLOCCO = 1280
CODA = 480
FINESTRA_MEL = 76
BANDE = 32
VETTORI = 16
DIMENSIONE = 96
SCALA = 32768.0
SOGLIA = 0.5
DI_FILA = 3
FREQUENZA = 16000


def sessione(percorso: Path) -> ort.InferenceSession:
    o = ort.SessionOptions()
    o.intra_op_num_threads = 1
    o.inter_op_num_threads = 1
    return ort.InferenceSession(str(percorso), o, providers=["CPUExecutionProvider"])


class Orecchio:
    """TalosOrecchio.kt, line by line."""

    def __init__(self, mel: ort.InferenceSession, emb: ort.InferenceSession, parola: ort.InferenceSession):
        self.mel, self.emb, self.parola = mel, emb, parola
        self.ingresso_mel = mel.get_inputs()[0].name
        self.ingresso_emb = emb.get_inputs()[0].name
        self.ingresso_parola = parola.get_inputs()[0].name
        self.azzera()

    def azzera(self) -> None:
        self.coda = np.zeros(CODA, dtype=np.float32)
        self.magazzino = np.ones((FINESTRA_MEL, BANDE), dtype=np.float32)
        self.vettori = np.zeros((VETTORI, DIMENSIONE), dtype=np.float32)
        self.quanti = 0
        self.di_fila = 0

    def finestra(self, blocco: np.ndarray) -> np.ndarray:
        f = np.concatenate([self.coda, blocco.astype(np.float32) / SCALA]).astype(np.float32)
        self.coda = f[BLOCCO:].copy()
        return f

    def spettro(self, finestra: np.ndarray) -> np.ndarray:
        uscita = self.mel.run(None, {self.ingresso_mel: finestra[None, :]})[0]
        return (uscita.reshape(-1, BANDE) / 10.0 + 2.0).astype(np.float32)

    def versa(self, fotogrammi: np.ndarray) -> None:
        nuovi = fotogrammi.shape[0]
        if nuovi >= FINESTRA_MEL:
            self.magazzino = fotogrammi[-FINESTRA_MEL:].copy()
        else:
            self.magazzino = np.concatenate([self.magazzino[nuovi:], fotogrammi])

    def vettore(self, magazzino: np.ndarray) -> np.ndarray:
        return self.emb.run(None, {self.ingresso_emb: magazzino[None, :, :, None]})[0].reshape(DIMENSIONE)

    def punteggio(self, vettore: np.ndarray) -> float | None:
        self.vettori = np.concatenate([self.vettori[1:], vettore[None, :]])
        self.quanti = min(self.quanti + 1, VETTORI)
        if self.quanti < VETTORI:
            return None
        return float(self.parola.run(None, {self.ingresso_parola: self.vettori[None]})[0].reshape(-1)[0])

    def giudica_e_conferma(self, vettore: np.ndarray) -> tuple[float | None, bool]:
        punteggio = self.punteggio(vettore)
        if punteggio is None:
            return None, False
        self.di_fila = self.di_fila + 1 if punteggio >= SOGLIA else 0
        if self.di_fila >= DI_FILA:
            self.azzera()  # TalosParola.kt: riconoscitore.azzera() + conferma.azzera()
            return punteggio, True
        return punteggio, False


def leggi_wav(p: Path) -> np.ndarray:
    with wave.open(str(p), "rb") as w:
        if w.getframerate() != FREQUENZA or w.getnchannels() != 1 or w.getsampwidth() != 2:
            raise SystemExit(f"{p}: serve 16 kHz mono 16 bit")
        return np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float64)


def versioni(audio: np.ndarray, seme: int) -> dict[str, np.ndarray]:
    rng = np.random.default_rng(seme)
    potenza = float(np.mean(audio ** 2)) or 1.0
    rumore = rng.standard_normal(audio.shape) * np.sqrt(potenza / 10.0)  # 10 dB SNR
    return {"pulita": audio, "meno12dB": audio * 10 ** (-12 / 20), "rumore10dB": audio + rumore}


def incornicia(audio: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    prima = rng.standard_normal(int(1.5 * FREQUENZA)) * 3.0
    dopo = rng.standard_normal(int(1.0 * FREQUENZA)) * 3.0
    x = np.concatenate([prima, audio, dopo])
    x = np.clip(np.round(x), -32768, 32767).astype(np.int16)
    resto = (-len(x)) % BLOCCO
    return np.concatenate([x, np.zeros(resto, dtype=np.int16)])


class Statistica:
    def __init__(self):
        self.massimo = 0.0
        self.somma = 0.0
        self.n = 0

    def aggiungi(self, a: np.ndarray, b: np.ndarray) -> None:
        d = np.abs(a.astype(np.float64) - b.astype(np.float64))
        self.massimo = max(self.massimo, float(d.max()))
        self.somma += float(d.sum())
        self.n += d.size

    def dict(self) -> dict:
        return {"massima": self.massimo, "media": self.somma / max(self.n, 1), "valori": self.n}


def corri(vecchio: Orecchio, nuovo: Orecchio, ombra: Orecchio, audio: np.ndarray, st: dict,
          azzera: bool = True) -> tuple[int, int, float, float]:
    """`vecchio` and `nuovo` run on their own, as the phone would: they give the
    decisions. `ombra` has the new models but follows `vecchio` step by step
    (its windows, its resets): it gives the numbers on the same inputs."""
    if azzera:
        vecchio.azzera()
        nuovo.azzera()
        ombra.azzera()
    scatti_v = scatti_n = 0
    picco_v = picco_n = 0.0
    for i in range(0, len(audio), BLOCCO):
        blocco = audio[i:i + BLOCCO]
        fv = vecchio.finestra(blocco)
        fn = nuovo.finestra(blocco)
        mv = vecchio.spettro(fv)
        mo = ombra.spettro(fv)
        st["mel"].aggiungi(mv, mo)
        mn = nuovo.spettro(fn)
        vecchio.versa(mv)
        ombra.versa(mo)
        nuovo.versa(mn)
        ev = vecchio.vettore(vecchio.magazzino)
        st["embedding"].aggiungi(ev, ombra.vettore(vecchio.magazzino))
        eo = ombra.vettore(ombra.magazzino)
        en = nuovo.vettore(nuovo.magazzino)
        pv, sv = vecchio.giudica_e_conferma(ev)
        po = ombra.punteggio(eo)
        if sv:
            ombra.azzera()
        pn, sn = nuovo.giudica_e_conferma(en)
        if pv is not None and po is not None:
            st["punteggio"].aggiungi(np.array([pv]), np.array([po]))
        if pv is not None:
            picco_v = max(picco_v, pv)
        if pn is not None:
            picco_n = max(picco_n, pn)
        scatti_v += int(sv)
        scatti_n += int(sn)
    return scatti_v, scatti_n, picco_v, picco_n


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--banco", type=Path, required=True)
    p.add_argument("--vecchi", type=Path, required=True)
    p.add_argument("--nuovi", type=Path, required=True)
    p.add_argument("--parola", type=Path, required=True)
    p.add_argument("--json", type=Path)
    a = p.parse_args()

    parola = sessione(a.parola)
    vecchio = Orecchio(sessione(a.vecchi / "melspectrogram.onnx"), sessione(a.vecchi / "embedding_model.onnx"), parola)
    nuovo = Orecchio(sessione(a.nuovi / "melspectrogram.onnx"), sessione(a.nuovi / "embedding_model.onnx"), parola)
    ombra = Orecchio(nuovo.mel, nuovo.emb, parola)
    st = {"mel": Statistica(), "embedding": Statistica(), "punteggio": Statistica()}

    rng = np.random.default_rng(279)
    esiti = {"positive": {}, "negative": {}}
    ribaltate = []
    flusso = []
    for gruppo in ("positive", "negative"):
        for k, wav in enumerate(sorted((a.banco / gruppo).glob("*.wav"))):
            audio = leggi_wav(wav)
            for nome, versione in versioni(audio, 1000 + k).items():
                x = incornicia(versione, rng)
                if gruppo == "negative" and nome == "pulita":
                    flusso.append(x)
                sv, sn, pv, pn = corri(vecchio, nuovo, ombra, x, st)
                chiave = f"{wav.name}:{nome}"
                esiti[gruppo][chiave] = {"vecchio": sv > 0, "nuovo": sn > 0, "picco_vecchio": pv, "picco_nuovo": pn}
                if (sv > 0) != (sn > 0):
                    ribaltate.append(chiave)

    # Long stream: every negative clip (as synthesised) back to back, no reset.
    lungo = np.concatenate(flusso)
    lv, ln, _, _ = corri(vecchio, nuovo, ombra, lungo, st)

    def conta(gruppo: str, chi: str) -> int:
        return sum(1 for e in esiti[gruppo].values() if e[chi])

    def per_versione(gruppo: str, chi: str) -> dict:
        out: dict[str, list[int]] = {}
        for k, e in esiti[gruppo].items():
            v = k.split(":")[1]
            out.setdefault(v, [0, 0])
            out[v][0] += int(e[chi])
            out[v][1] += 1
        return {v: f"{x[0]}/{x[1]}" for v, x in out.items()}

    rapporto = {
        "numeri": {k: s.dict() for k, s in st.items()},
        "riconoscimento": {
            "positive": len(esiti["positive"]),
            "negative": len(esiti["negative"]),
            "veri_positivi": {"vecchio": conta("positive", "vecchio"), "nuovo": conta("positive", "nuovo")},
            "falsi_allarmi": {"vecchio": conta("negative", "vecchio"), "nuovo": conta("negative", "nuovo")},
            "veri_positivi_per_versione": {"vecchio": per_versione("positive", "vecchio"), "nuovo": per_versione("positive", "nuovo")},
            "falsi_allarmi_per_versione": {"vecchio": per_versione("negative", "vecchio"), "nuovo": per_versione("negative", "nuovo")},
            "flusso_lungo_secondi": round(len(lungo) / FREQUENZA, 1),
            "flusso_lungo_attivazioni": {"vecchio": lv, "nuovo": ln},
            "decisioni_ribaltate": ribaltate,
        },
    }
    testo = json.dumps(rapporto, indent=2, ensure_ascii=False)
    print(testo)
    if a.json:
        a.json.write_text(testo, encoding="utf-8")
        dettaglio = a.json.with_suffix(".clip.json")
        dettaglio.write_text(json.dumps(esiti, indent=1), encoding="utf-8")


if __name__ == "__main__":
    sys.exit(main())
