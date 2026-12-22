/**
 * P10: the exact attachment fingerprint from the host and the send card wired to `chiedi`.
 * (a) attrezzo.mjs fills `allegato` { name, size, sha256 } on an attachment chip only when the chip names a file the person wrote in
 *     their request, the file is a real local file (no link, no junction in the path) and its size agrees with the size on screen;
 *     otherwise the field stays empty and the message stays incomplete (fail closed).
 * (b) the frontend card shows the whole message; the hidden state says why in simple Italian and has no send button; `chiedi` gives
 *     the card's answer back with the token the host keeps; «Annulla tutto» (Non inviare) and a timeout never send.
 * Local temp files only, no network, no mail, no clicks.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { allegatiConImpronta, leggiAllegatoDalDisco } from '../src/computer-use/attrezzo.mjs';
import { leggiMessaggio, portaRevisioneInvio, creaRevisioneInvio, motivoIncompleto } from '../src/computer-use/conferma-invio.mjs';
import { creaRegistroConsegna } from '../src/computer-use/consegna-pendente.mjs';
import { creaConfermaInvio } from '../frontend/src/components/computer-use/conferma-invio.js';
import { impostaLingua } from '../frontend/src/components/lingua.js';
import { documento, clic } from '../frontend/tests/unit/aiuto-dom-blocchi.mjs';

const sha = b => createHash('sha256').update(b).digest('hex');
const cartella = () => mkdtempSync(join(tmpdir(),'cu-p10-'));
const registro = () => creaRegistroConsegna(join(cartella(),'pending'));
const campo = (nome,valore) => ({ ruolo:'campo',nome,valore });
const scena = (chip,extra = {}) => ({ app:'Chrome',origine:'https://posta.example',elementi:[
  campo('Da','acquisti@studio.example'),campo('A','marta@onda.example'),campo('Cc','luca@onda.example'),campo('Ccn','ada@studio.example'),
  campo('Oggetto','Preventivo audio'),campo('Corpo del messaggio','Buongiorno, in allegato la proposta.'),
  { ruolo:'pulsante',nome:chip,...extra }] });
const msg = (mod = {}) => ({ complete:true,bccReadable:true,from:'acquisti@studio.example',app:'Chrome',origin:'https://posta.example',
  recipients:[{ role:'to',name:'Marta Riva',address:'marta@onda.example' },{ role:'cc',address:'luca@onda.example' },{ role:'bcc',name:'Ada Villa',address:'ada@studio.example' }],
  subject:'Preventivo audio',body:'Buongiorno, in allegato la proposta.',attachments:[{ name:'Preventivo.pdf',size:148000,sha256:sha('a') }],...mod });

test('P10-01 · match: the host fills the exact size and sha256 of a file the person named',() => {
  const d = cartella(); const p = join(d,'Preventivo.pdf'); const dati = Buffer.alloc(148000,7); writeFileSync(p,dati);
  assert.deepEqual(leggiAllegatoDalDisco(p),{ byte:148000,sha256:sha(dati) });
  const s = scena('Preventivo.pdf (148 KB)');
  s.elementi = allegatiConImpronta(s.elementi,[p]);
  assert.deepEqual(s.elementi.at(-1).allegato,{ name:'Preventivo.pdf',size:148000,sha256:sha(dati) });
  const m = leggiMessaggio(s);
  assert.equal(m.complete,true);
  assert.deepEqual(m.attachments,[{ name:'Preventivo.pdf',size:148000,sha256:sha(dati) }]);
});

test('P10-02 · mismatch: a size on screen that does not agree, or an allegato from the helper, leaves the message incomplete',() => {
  const d = cartella(); const p = join(d,'Preventivo.pdf'); writeFileSync(p,Buffer.alloc(148000,7));
  const s = scena('Preventivo.pdf (90 KB)');
  s.elementi = allegatiConImpronta(s.elementi,[p]);
  assert.equal(s.elementi.at(-1).allegato,undefined);
  assert.equal(leggiMessaggio(s).complete,false);
  // un allegato che arriva già scritto (dall'aiutante o dalla pagina) non vale: lo scrive solo l'ospite
  const finto = scena('Preventivo.pdf (148 KB)',{ allegato:{ name:'Preventivo.pdf',size:148000,sha256:sha('x') } });
  finto.elementi = allegatiConImpronta(finto.elementi,[]);
  assert.equal(finto.elementi.at(-1).allegato,undefined);
  assert.equal(leggiMessaggio(finto).complete,false);
  // il file cambia dopo il sì: la sha256 nuova chiede una carta nuova, mai l'invio
  const r = creaRevisioneInvio({ impostazioni:() => ({ sendReview:true }),registro:registro() });
  const { card,approvalToken } = r.richiedi(msg());
  assert.equal(r.rispondi({ requestId:card.requestId,revision:card.revision,fingerprint:card.fingerprint,action:'send',approvalToken }).ok,true);
  const dopo = r.primaDellInvio(msg({ attachments:[{ name:'Preventivo.pdf',size:148000,sha256:sha('b') }] }));
  assert.equal(dopo.ok,false);
  assert.equal(dopo.reason,'changed');
});

test('P10-03 · unresolvable: no named path, two files with the same name, a junction in the path: no allegato',() => {
  const d = cartella(); const p = join(d,'Preventivo.pdf'); writeFileSync(p,Buffer.alloc(148000,7));
  const nessuno = scena('Preventivo.pdf (148 KB)'); nessuno.elementi = allegatiConImpronta(nessuno.elementi,[join(d,'altro.pdf')]);
  assert.equal(nessuno.elementi.at(-1).allegato,undefined);
  assert.equal(leggiMessaggio(nessuno).complete,false);
  const due = join(d,'due'); mkdirSync(due); writeFileSync(join(due,'Preventivo.pdf'),Buffer.alloc(148000,7));
  const doppio = scena('Preventivo.pdf (148 KB)'); doppio.elementi = allegatiConImpronta(doppio.elementi,[p,join(due,'Preventivo.pdf')]);
  assert.equal(doppio.elementi.at(-1).allegato,undefined);
  const ponte = join(d,'ponte'); symlinkSync(due,ponte,'junction');
  assert.equal(leggiAllegatoDalDisco(join(ponte,'Preventivo.pdf')),null);
  assert.equal(leggiAllegatoDalDisco(join(d,'manca.pdf')),null);
  const giunto = scena('Preventivo.pdf (148 KB)'); giunto.elementi = allegatiConImpronta(giunto.elementi,[join(ponte,'Preventivo.pdf')]);
  assert.equal(giunto.elementi.at(-1).allegato,undefined);
  assert.equal(leggiMessaggio(giunto).complete,false);
});

test('P10-04 · the card shows from, every recipient with Bcc, subject, body, attachment with size, app and origin',() => {
  impostaLingua('it');
  const r = creaRevisioneInvio({ impostazioni:() => ({ sendReview:true }),registro:registro() });
  const { card } = r.richiedi(msg());
  const n = creaConfermaInvio(documento(),{ app:'chrome',requestId:card.requestId,send:card });
  const t = n.textContent;
  for (const x of ['acquisti@studio.example','marta@onda.example','luca@onda.example','ada@studio.example','Ccn','Preventivo audio',
    'Buongiorno, in allegato la proposta.','Preventivo.pdf · 148 kB','Chrome','posta.example']) assert.ok(t.includes(x),x);
  assert.ok(n.querySelector('[data-a="approve"]'));
});

test('P10-05 · hidden state: the reason in simple Italian, no send button',() => {
  impostaLingua('it');
  for (const why of ['bcc','sender','subject','body','recipients','parts','hidden','unreadable','inventato']) {
    const n = creaConfermaInvio(documento(),{ app:'chrome',send:{ status:'cancelled',reason:'hidden',why } });
    assert.equal(n.querySelector('[data-a="approve"]'),null);
    assert.equal(n.querySelector('[data-a="send"]'),null);
    assert.equal(n.querySelectorAll('button').length,0);
    assert.ok(n.textContent.includes('non lo invio'));
    assert.ok(n.querySelector('.why')?.textContent.length > 10,why);
  }
  assert.match(creaConfermaInvio(documento(),{ app:'chrome',send:{ status:'cancelled',reason:'hidden',why:'bcc' } }).textContent,/copia nascosta/u);
  assert.equal(motivoIncompleto(null),'unreadable');
  assert.equal(motivoIncompleto({ ...msg(),complete:false,bccReadable:false }),'bcc');
  assert.equal(motivoIncompleto({ ...msg(),complete:false,body:null }),'body');
  assert.equal(motivoIncompleto({ ...msg(),complete:false }),'parts');
});

const porta = (mostra,extra = {}) => portaRevisioneInvio({ impostazioni:() => ({ sendReview:true }),registro:registro(),mostra,...extra });
test('P10-06 · chiedi gives the card answer back: send only with «Invia», never with «Annulla tutto» or a timeout',async () => {
  impostaLingua('it');
  const viste = [];
  // la persona clicca sulla carta vera: la risposta è quella che la carta manda
  const cliccando = azione => async x => { viste.push(JSON.stringify(x)); let a = null;
    const n = creaConfermaInvio(documento(),x,{ invia:v => { a = v; } }); clic(n.querySelector(`[data-a="${azione}"]`)); return a; };
  const si = porta(cliccando('approve'));
  let r = si.revisione.richiedi(msg());
  let x = await si.chiedi({ card:r.card,scena:'06',approvalToken:r.approvalToken });
  assert.equal(si.revisione.rispondi(x).status,'authorized');
  assert.ok(viste.every(v => !v.includes(r.approvalToken)),'il gettone non esce mai');
  const no = porta(cliccando('deny'));
  r = no.revisione.richiedi(msg());
  x = await no.chiedi({ card:r.card,scena:'06',approvalToken:r.approvalToken });
  assert.equal(no.revisione.rispondi(x).status,'cancelled');
  assert.equal(no.revisione.primaDellInvio(msg()).reason,'not-authorized');
  const muto = porta(() => new Promise(() => {}),{ tettoMs:20 });
  r = muto.revisione.richiedi(msg());
  assert.equal(await muto.chiedi({ card:r.card,scena:'06',approvalToken:r.approvalToken }),null);
  assert.equal(muto.revisione.primaDellInvio(msg()).reason,'not-authorized');
  const vecchia = porta(async () => ({ action:'send',requestId:'altra',revision:1,fingerprint:'x' }));
  r = vecchia.revisione.richiedi(msg());
  assert.equal(await vecchia.chiedi({ card:r.card,scena:'06',approvalToken:r.approvalToken }),null);
  const strana = porta(async x => ({ action:'forse',requestId:x.requestId,revision:x.send.revision,fingerprint:x.send.fingerprint }));
  r = strana.revisione.richiedi(msg());
  assert.equal(await strana.chiedi({ card:r.card,scena:'06',approvalToken:r.approvalToken }),null);
  assert.equal(await porta(undefined).chiedi({ card:r.card,approvalToken:r.approvalToken }),null,'senza carta collegata nessun sì');
  // lo stato nascosto si mostra senza attendere una risposta
  const mostrati = [];
  const p = porta(async x => { mostrati.push(x); return { action:'send' }; });
  await p.leggi({ elementi:[] });
  p.rifiuto('hidden');
  assert.deepEqual(mostrati.map(x => x.send),[{ status:'cancelled',reason:'hidden',why:'bcc' }]);
});
