// Le prove storiche simulano l'aiutante. Simulano anche l'aggancio e una lettura valida
// senza avviare PowerShell. Le prove del freno importano l'ospite direttamente.
import { creaOspiteComputerUse as crea } from '../src/computer-use/attrezzo.mjs';
export * from '../src/computer-use/attrezzo.mjs';

export function frenoFinto(sensoreInput) {
  return {
    armaEsc: (fn, mano) => sensoreInput?.armaEsc ? sensoreInput.armaEsc(fn, mano) : () => {},
    gancio: () => sensoreInput?.gancio ? sensoreInput.gancio() : true,
    ultimoInput: () => sensoreInput ? sensoreInput.ultimoInput() : 1,
    ...(sensoreInput?.attendiGancio ? { attendiGancio: () => sensoreInput.attendiGancio() } : {}),
  };
}

export function creaOspiteComputerUse({ sensoreInput, ...opzioni }) {
  return crea({ ...opzioni, sensoreInput: frenoFinto(sensoreInput) });
}
