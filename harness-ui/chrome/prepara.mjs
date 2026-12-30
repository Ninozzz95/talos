// Build leggera MV3 del pannello B, con font locali del desktop.
import { cp, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from '../frontend/node_modules/esbuild/lib/main.js';

export async function preparaEstensione(dir) {
  const local = file => fileURLToPath(new URL(file,import.meta.url));
  await mkdir(dir,{recursive:true});
  for (const file of ['manifest.json','worker.mjs','pannello.html','pannello.css','../public/fonts']) {
    await cp(local(file),join(dir,file.split('/').pop()),{recursive:true});
  }
  await cp(local('../public/talos/brand/logo-short.svg'),join(dir,'talos/brand/logo-short.svg'));
  await cp(local('../../THIRD_PARTY_NOTICES.md'),join(dir,'THIRD_PARTY_NOTICES.md'));
  await build({entryPoints:[local('scheda.mjs')],outfile:join(dir,'scheda.mjs'),format:'esm',target:'chrome116',bundle:true});
  await build({entryPoints:[local('pannello.mjs')],outfile:join(dir,'pannello.mjs'),
    format:'esm',target:'chrome116',bundle:true,external:['./scheda.mjs']});
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await preparaEstensione(process.argv[2]);
}
