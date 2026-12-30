// Solo il pannello decide. Nessuna capacità persistente per la lettura o la pressione di un controllo.
const prefix = 'talos.write.v1.';
async function chiave({url,field,name,role,type}) {
  if (type !== 'type' || !field || !name || !['textbox','searchbox'].includes(role)) return null;
  const {origin,pathname,search,hash} = new URL(url);
  const bytes = new TextEncoder().encode(JSON.stringify([origin,pathname,search,hash,field,name,role]));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
  return prefix+Array.from(digest,x=>x.toString(16).padStart(2,'0')).join('');
}

import { eDiPosta } from '../src/computer-use/chrome/esito-invio.mjs';

export function permessiCampo(area) {
  const ready = () => area.setAccessLevel({accessLevel:'TRUSTED_CONTEXTS'});
  async function elenca() {
    await ready();
    return Object.entries(await area.get(null)).filter(([k,v])=>k.startsWith(prefix) &&
      typeof v?.name==='string' && typeof v?.site==='string')
      .map(([key,{site,name}])=>({key,site,name}));
  }
  return {
    elenca,
    async consente(scope) {
      const key = await chiave(scope);
      return Boolean(key && (await elenca()).some(item=>item.key===key));
    },
    async salva(scope, confermato) {
      const key = await chiave(scope);
      if (!key || confermato !== true) throw Error('permission');
      await ready();
      await area.set({[key]:{site:new URL(scope.url).host,name:scope.name}});
    },
    async revoca(key) {
      if (!key.startsWith(prefix)) throw Error('permission');
      await ready();
      await area.remove(key);
    },
  };
}

export function allegatoSingolo() {
  let target = null;
  return {
    presente:()=>Boolean(target),
    scegli(t) { target = t; },
    annulla() { target = null; },
    consuma() { const value = target; target = null; return value; },
  };
}

export function provaAzione({type,text,name,url},{actual,verified}) {
  const write = type==='type';
  return {type,name,url,requested:write ? text : name,actual,
    verified:verified===true && typeof actual==='string' && (!write || actual===text)};
}
// giudice, 029, quinto e sesto giro: gli esiti che passano all'host come sono. 'busy' (scheda occupata) viene prima di ogni clic:
// ridotto a 'changed' l'host lo leggerebbe come un clic forse partito. Il resto resta 'changed' (incerto).
export const ESITI_PASSANTI=Object.freeze(new Set(['sensitive','changed-before-click','sent-closed','sent-unknown','busy']));
export const esitoPerLHost=m=>ESITI_PASSANTI.has(m)?m:'changed';
// Sesto giro (difetto 2): dopo il clic di un invio (finestra chiusa, clic incerto, o premuto ma non verificato) il pannello ha la sua
// schermata, con le parole dell'host: niente «Non verificato», niente «Riprendi dalla bozza», niente bozza rimessa.
export function esitoDelPannello(scope,{invio=false,verified,actual,errore}={}) {
  // Come l'host (compito.mjs): fermi prima del clic solo quelli detti; ogni altro errore di un invio è un clic forse partito.
  const dopoIlClic=errore ? !['changed-before-click','sensitive','busy'].includes(errore) : verified!==true;
  if (invio && dopoIlClic) return {screen:'sent',
    proof:{...provaAzione(scope,{}),inviato:errore==='sent-closed'?'closed':'unknown',posta:eDiPosta(scope?.url)}};
  const proof=provaAzione(scope,errore ? {} : {actual,verified});
  // Settimo giro (B1): scheda occupata = fermo prima del clic; il pannello lo dice, come l'host (compito.mjs).
  if (errore==='busy') proof.primaDelClic=true;
  return {screen:proof.verified?'ok':'changed',proof};
}
// Settimo giro (M1): cosa resta dopo uno Stop. Sulla schermata dell'invio niente: carta e prova restano, mai «Riprendi».
// Durante un invio (sesto giro, difetti 2-3) lo Stop può arrivare dopo il clic: «Potrei aver premuto Invia».
export function dopoLoStop(screen,invio) {
  if (screen==='sent') return null;
  const inFlight=['writing','checking'].includes(screen);
  return inFlight && invio ? esitoDelPannello(invio,{invio:true,errore:'sent-unknown'}) : {screen:'stopped',inFlight};
}
// Una lettura della guardia sulla prova della carta. Un campo diventato segreto resta segreto: nessun valore dopo, nemmeno se la
// pagina lo rimette in chiaro («mostra password»). Il valore si tiene solo se la pagina l'ha cambiato.
// Una navigazione (anche l'invio del modulo) chiude la guardia: le prove restano nel filo, chiuse, senza «Rileggi ora».
export function chiudiProve(storia,prova) {
  const tenute=[...(storia ?? []),prova].filter(Boolean);
  for (const p of tenute) p.chiusa=true;
  return tenute;
}
export function aggiornaRicontrollo(p,r) {
  const prima=p.ricontrollo;
  if (r.stato==='segreto') p.segreto=true;
  const stato=p.segreto && r.stato!=='assente' ? 'segreto' : r.stato;
  p.ricontrollo={stato,invio:r.invio===true || (stato==='ok' && prima?.invio===true),fine:r.fine===true,adesso:r.adesso===true};
  if (stato==='cambiato' && typeof r.valore==='string') p.ricontrollo.valore=r.valore;
  if (p.segreto) p.actual=null;
  return p;
}
