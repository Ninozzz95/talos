// Anche la sola apertura incrementa gli usi. La v4 di PLACEMENT-PAGE
// ha quindi una copia distinta dalla cronologia di UNDO-01.
export function banchiSchermo(punto) {
  const sei = p => Array.from({length:6}, (_,i) => p * 10 + i)
  const liberta = [...sei(5),570,571,572,573,500,501,502,503,504,505]
  const cartaVersioni = [6,7,9].flatMap(sei)
  const impostazioni = [...sei(8),800,801,802]
  switch (punto) {
    case '5': return liberta
    case '67': return cartaVersioni
    case '8': return impostazioni
    case '5678': return [...new Set([...liberta,...cartaVersioni,...impostazioni])]
    default: return []
  }
}
