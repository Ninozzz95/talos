/*
 * Row 86, cure L5b (review L5, finding 2): the secrets that block a /bug report are not only the environment's. The PC passes its
 * keyring (harness-ui/src/segnalazione-prepara.mjs:47-49, http-app.mjs `valoriDelleChiaviConosciute`); the CLI passes the same two
 * stores: the provider keys the kernel store holds in memory (`segretiInMemoria`, loaded once from the keyring) and every saved
 * search key (`talos-harness-search`, one account per source). Hermes redacts before any upload (hermes_cli/debug.py).
 * ⛔ Fail closed: a store that cannot be read throws BUG_SECRETS_UNAVAILABLE and the report is blocked, never prepared with a list
 * that may be short. The values are returned to the core only: never printed, logged or saved.
 */
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import type {CliPaths} from '../paths.ts';

export const BUG_SECRETS_UNAVAILABLE='BUG_SECRETS_UNAVAILABLE';
type KeyringReader={get(service:string,account:string):unknown;elenca?(service:string):unknown};
/** Round 3 (judge 17/12): the shared reader of what the keyring REALLY holds (harness-ui/src/segnalazione-segreti-portachiavi.mjs). */
type KeyringSecrets=(options:{keyring:KeyringReader;idsRicerca:readonly string[]})=>unknown;
/** Loads the shared reader from the same harness-ui the CLI composes with. */
export async function keyringSecretsReader(repoRoot:string):Promise<KeyringSecrets>{
  const mod=await import(pathToFileURL(join(repoRoot,'harness-ui','src','segnalazione-segreti-portachiavi.mjs')).href);
  return mod.segretiDelPortachiavi as KeyringSecrets;
}
const unavailable=()=>Object.assign(new Error(BUG_SECRETS_UNAVAILABLE),{code:BUG_SECRETS_UNAVAILABLE});

/** Every saved key value, trimmed and de-duplicated. Throws BUG_SECRETS_UNAVAILABLE on any read that fails. */
export async function savedSecrets({providerSecrets,keyring,searchService,searchIds,keyringSecrets}:
  {providerSecrets:(()=>unknown)|undefined;keyring:KeyringReader|null|undefined;searchService:string;searchIds:readonly string[];keyringSecrets?:KeyringSecrets}):Promise<string[]>{
  if(typeof providerSecrets!=='function'||!keyring||typeof keyring.get!=='function')throw unavailable();
  let rows:unknown;try{rows=await providerSecrets();}catch{throw unavailable();}
  if(!Array.isArray(rows))throw unavailable();
  const out=new Set<string>();const put=(value:unknown)=>{if(typeof value==='string'&&value.trim())out.add(value.trim());};
  for(const value of rows)put(value);
  /* round 3: the plan tokens, the remote identity and, when the keyring can list, every entry the CLI owns (else the search ids) */
  if(keyringSecrets){let more:unknown;try{more=await keyringSecrets({keyring,idsRicerca:searchIds});}catch{throw unavailable();}
    if(!Array.isArray(more))throw unavailable();for(const value of more)put(value);}
  else for(const id of searchIds){let value:unknown;try{value=await keyring.get(searchService,id);}catch{throw unavailable();}put(value);}
  return[...out];
}

/**
 * `talos -p "/bug …"` runs before the runtime is composed: the same stores are opened here, read-only, from the same resolver
 * (`openCredentialStore`) and the same scoped keyring the composition uses (`scopeCliKeyring`). A keyring that does not open, or a
 * provider key the store could not read, throws.
 */
export async function loadSavedSecrets({repoRoot,paths,env=process.env,config}:
  {repoRoot:string;paths:CliPaths;env?:Record<string,string|undefined>;config?:any}):Promise<string[]>{
  try{
    const {openCredentialStore}=await import('../provider/store.ts');const {scopeCliKeyring,keyringRigoroso}=await import('../runtime/talos-composition.ts');
    const opened=openCredentialStore({repoRoot,scope:paths.dataRoot,env,config});
    const keyring=scopeCliKeyring(keyringRigoroso(opened.keyring as any));if(!keyring)throw unavailable();
    const src=join(repoRoot,'harness-ui','src');
    const cred=await import(pathToFileURL(join(src,'provider-credential-store.mjs')).href);
    const search=await import(pathToFileURL(join(src,'search-source-store.mjs')).href);
    let unreadable=false;
    const store=cred.createProviderCredentialStore({env,keyring,runtimeFile:join(paths.dataRoot,'provider-runtime.json'),
      logger:(message:unknown)=>{if(/keychain/iu.test(String(message)))unreadable=true;}});
    const loaded=store.loadFromKeyring?.();
    if(unreadable||loaded?.available!==true)throw unavailable();
    return await savedSecrets({providerSecrets:()=>store.segretiInMemoria?.(),keyring,searchService:search.KEYRING_SERVICE_RICERCA,searchIds:search.FONTI_RICERCA_IDS,keyringSecrets:await keyringSecretsReader(repoRoot)});
  }catch{throw unavailable();}
}
