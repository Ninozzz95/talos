// La fonte A numera da zero e applica il tema durante go().
// La fonte B usa il numero della scena e richiede il tema sul documento prima di go().
export function preparaSelezione({ source, start, theme }) {
  const variants = {};
  const dark = theme === 'dark';
  if (source === 'A') {
    variants[0] = variants[1] = 'A';
    return { index: start - 1, variants, dark };
  }
  variants[12] = variants[13] = variants[21] = 'A';
  return { index: start, variants, dark, theme };
}
