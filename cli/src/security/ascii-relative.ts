import path from 'node:path';
/* Lot 1 adversarial check, HIGH: Node's path.win32.relative compares with String#toLowerCase, which also folds the Kelvin sign
   U+212A into `k`, the Angstrom sign U+212B into `å` and the Ohm sign U+2126 into `ω`. NTFS keeps those as different names, so
   with the project `…\wsk` a write to `…\wsK\x.txt` (Kelvin) was judged inside and created a sibling folder OUTSIDE the
   project. Here capitals fold in ASCII only (A-Z), as Codex compares Windows paths with eq_ignore_ascii_case: any other
   difference is a different name, so the answer can only move toward «outside», never toward «inside». */
const asciiLower=(text:string)=>text.replace(/[A-Z]/gu,c=>c.toLowerCase());
/** path.relative with Windows capitals folded in ASCII only; on POSIX it is path.relative itself. */
export function relativeAsciiFold(from:string,to:string,win:boolean=path.sep==='\\'):string{
  if(!win)return path.relative(from,to);
  const a=path.win32.resolve(from),b=path.win32.resolve(to);
  if(asciiLower(a)===asciiLower(b))return '';
  const sa=a.split('\\').filter(Boolean),sb=b.split('\\').filter(Boolean);
  let i=0;while(i<sa.length&&i<sb.length&&asciiLower(sa[i]!)===asciiLower(sb[i]!))i++;
  /* different roots (another drive, a share, a device form): the absolute target, as path.win32.relative answers */
  if(i===0)return b;
  return [...Array<string>(sa.length-i).fill('..'),...sb.slice(i)].join('\\');
}
