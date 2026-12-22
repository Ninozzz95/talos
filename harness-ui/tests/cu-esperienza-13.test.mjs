// P13. Security cure of the send card (adversarial review of P07-P11): ALTO-3, MEDIO-1, MEDIO-2, B1, B2, B5.
// One case per finding. Imports are namespaces, so a missing export fails only its own case.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as C from '../src/computer-use/conferma-invio.mjs';
import * as A from '../src/computer-use/attrezzo.mjs';
import { creaRegistroConsegna } from '../src/computer-use/consegna-pendente.mjs';
import { creaConfermaInvio } from '../frontend/src/components/computer-use/conferma-invio.js';
import { impostaLingua } from '../frontend/src/components/lingua.js';
import { documento } from '../frontend/tests/unit/aiuto-dom-blocchi.mjs';

const sha = b => createHash('sha256').update(b).digest('hex');
const cartella = () => mkdtempSync(join(tmpdir(),'cu-p13-'));
const revisione = () => C.creaRevisioneInvio({ impostazioni:() => ({ sendReview:true }),registro:creaRegistroConsegna(join(cartella(),'pending')) });
const campo = (nome,valore,extra = {}) => ({ ruolo:'campo',nome,valore,...extra });
const scena = (...extra) => ({ app:'Chrome',origine:'https://posta.example',elementi:[campo('Da','acquisti@studio.example'),campo('A','marta@onda.example'),
  campo('Ccn','ada@studio.example'),campo('Oggetto','Preventivo audio'),campo('Corpo del messaggio','Buongiorno, in allegato la proposta.'),
  { ruolo:'pulsante',nome:'Invia' },...extra] });
const conCorpo = (corpo) => { const s = scena(); s.elementi[4] = { ...s.elementi[4],...corpo }; return s; };

test('P13-01 · ALTO-3: chips in any format and bare file names are attachments; Reply-To, Sender, Inoltra are read; unknown parts stop',() => {
  assert.equal(C.leggiMessaggio(scena()).complete,true,'the base mail is complete');
  for (const n of ['Preventivo.pdf (148 K)','Preventivo.pdf 148 KB','Preventivo.pdf, 148 KB','Rimuovi allegato Preventivo.pdf','chiavi_id_rsa.txt'])
    assert.equal(C.leggiMessaggio(scena({ ruolo:'pulsante',nome:n })).complete,false,n);
  // a chip in another format with the host fingerprint counts once, its remove button does not add a second one
  const a = { name:'Preventivo.pdf',size:148000,sha256:sha('a') };
  const uno = C.leggiMessaggio(scena({ ruolo:'pulsante',nome:'Preventivo.pdf, 148 KB',allegato:a },{ ruolo:'pulsante',nome:'Rimuovi allegato Preventivo.pdf' }));
  assert.deepEqual([uno.complete,uno.attachments.length],[true,1]);
  for (const [n,v] of [['Firma','Marco, direttore'],['Testo citato','> vecchia mail'],['Note interne','x']]) {
    const m = C.leggiMessaggio(scena(campo(n,v)));
    assert.equal(m.complete,false,n); assert.equal(C.motivoIncompleto(m),'extra',n);
  }
  const r = C.leggiMessaggio(scena(campo('Reply-To','raccolta@altro.example')));
  assert.deepEqual([r.complete,r.replyTo,C.messaggioCompleto(r)],[true,['raccolta@altro.example'],true]);
  assert.deepEqual(C.leggiMessaggio(scena(campo('Rispondi a','Raccolta <raccolta@altro.example>'))).replyTo,['raccolta@altro.example']);
  assert.equal(C.leggiMessaggio(scena(campo('Reply-To','Raccolta e altri 2'))).complete,false,'a reply-to that cannot be read');
  const snd = C.leggiMessaggio(scena(campo('Per conto di','capo@studio.example')));
  assert.deepEqual([snd.sender,C.messaggioCompleto(snd)],['capo@studio.example',true]);
  const fwd = C.leggiMessaggio(scena(campo('Inoltra a','terzi@fuori.example')));
  assert.ok(fwd.complete && fwd.recipients.some(x => x.address === 'terzi@fuori.example'),'forward-to is a recipient on the card');
  const c = revisione().richiedi({ ...r,sender:'capo@studio.example' });
  assert.equal(c.ok,true); assert.equal(c.card.replyTo[0].address,'raccolta@altro.example'); assert.equal(c.card.sender,'capo@studio.example');
});

test('P13-02 · MEDIO-1 + B5: the fingerprint is the uploaded bytes, the size matches exactly, the card shows a short sha256',() => {
  const d = cartella(); const p = join(d,'Preventivo.pdf'); const caricati = Buffer.alloc(148000,7); writeFileSync(p,caricati);
  const reg = A.caricamentoDaScrittura({ testo:p,percorsi:[p] });
  assert.deepEqual(reg,{ nome:'Preventivo.pdf',byte:148000,sha256:sha(caricati) });
  assert.equal(A.caricamentoDaScrittura({ testo:join(d,'altro.pdf'),percorsi:[p] }),null,'only a path the person named');
  writeFileSync(p,Buffer.alloc(148000,9)); // the file on disk changes after the upload
  const [e] = A.allegatiConImpronta([{ ruolo:'pulsante',nome:'Preventivo.pdf (148 KB)' }],[reg]);
  assert.equal(e.allegato?.sha256,sha(caricati),'the bytes that were uploaded, not the file on disk now');
  assert.deepEqual([A.grandezzaCombacia(148900,'148 KB'),A.grandezzaCombacia(147200,'148 KB'),A.grandezzaCombacia(148000,'148 KB')],[false,false,true]);
  const [x] = A.allegatiConImpronta([{ ruolo:'pulsante',nome:'Preventivo.pdf (148 KB)' }],[{ ...reg,byte:148900 }]);
  assert.equal(x.allegato,undefined,'size off by one in the last digit');
  const [y] = A.allegatiConImpronta([{ ruolo:'pulsante',nome:'Preventivo.pdf (148 KB)' }],[reg,{ ...reg,sha256:sha('b') }]);
  assert.equal(y.allegato,undefined,'two different uploads with the same name');
  const m = C.leggiMessaggio(scena(e));
  const { card } = revisione().richiedi(m);
  assert.equal(card.attachments[0].sha256,sha(caricati));
  impostaLingua('it');
  const n = creaConfermaInvio(documento(),{ app:'chrome',requestId:card.requestId,send:card });
  assert.ok(n.querySelector('[title="sha256 '+sha(caricati).slice(0,12)+'"]'),'short sha256 on the attachment row of the card');
});

test('P13-03 · MEDIO-2: the host passes the HTML body; rich bodies without HTML, style url(), bdo/dir, remote images and removed spaces stop',() => {
  const corpo = A.elementoDelCiclo({ element_index:4,role:'document',label:'Corpo del messaggio',value:'Ciao',html:'<p>Ciao</p>' });
  assert.equal(corpo.html,'<p>Ciao</p>','the host reads the HTML body');
  assert.equal(A.elementoDelCiclo({ element_index:4,role:'document',label:'Corpo del messaggio',value:'Ciao' }).ricco,true,'a document body is rich');
  const ricco = C.leggiMessaggio(conCorpo({ ricco:true }));
  assert.deepEqual([ricco.complete,C.motivoIncompleto(ricco)],[false,'rich']);
  const conLink = C.leggiMessaggio(scena({ ruolo:'collegamento',nome:'qui' }));
  assert.deepEqual([conLink.complete,C.motivoIncompleto(conLink)],[false,'rich'],'a link in the compose window without html');
  const base = { body:'Ciao' };
  for (const [html,body,perche] of [['<p style="background:url(https://spia.example/p.gif)">Ciao</p>','Ciao','style url()'],
    ['<p><bdo dir="rtl">0001</bdo></p>','0001','bdo'],['<p dir="rtl">Ciao</p>','Ciao','dir'],
    ['<p>Ciao<img src="https://spia.example/p.gif"></p>','Ciao','remote image'],['<p>the<i></i>rapist</p>','the rapist','removed spaces']])
    assert.equal(C.partiNascoste({ ...base,body,html }),true,perche);
  assert.equal(C.partiNascoste({ body:'Buongiorno,\nil preventivo',html:'<p>Buongiorno,</p><p>il preventivo</p>' }),false,'paragraphs are spaces');
  const nascosto = C.leggiMessaggio(conCorpo({ valore:'Ciao',html:'<p style="background:url(https://spia.example/p.gif)">Ciao</p>' }));
  assert.equal(C.motivoIncompleto(nascosto),'hidden');
});

test('P13-04 · B1: the comment on the approval token says what it really is',() => {
  const src = readFileSync(fileURLToPath(new URL('../src/computer-use/conferma-invio.mjs',import.meta.url)),'utf8');
  assert.ok(!src.includes('che lo aggiunge al clic sulla carta'),'old misleading text');
  assert.ok(/gettone[\s\S]{0,400}non è un segreto della persona/u.test(src),'the comment says the token is not the defence');
});

test('P13-05 · B2: bidi controls and zero-width characters in subject or body stop the send',() => {
  for (const [k,v] of [['Oggetto','Fattura ‮fdp.exe'],['Oggetto','Pre​ventivo'],['Corpo del messaggio','Ciao⁦ x⁩'],['Corpo del messaggio','a﻿b']]) {
    const s = scena(); s.elementi = s.elementi.map(e => e.nome === k ? { ...e,valore:v } : e);
    const m = C.leggiMessaggio(s);
    assert.equal(C.messaggioCompleto(m),false,JSON.stringify(v)); assert.equal(C.motivoIncompleto(m),'format',JSON.stringify(v));
  }
  assert.equal(C.messaggioCompleto(C.leggiMessaggio(conCorpo({ valore:'Riga uno\nRiga due\tfine' }))),true,'newlines and tabs are fine');
});
