import test from 'node:test';
import assert from 'node:assert/strict';
import { permessiCampo, allegatoSingolo, provaAzione, aggiornaRicontrollo, chiudiProve } from '../chrome/consenso.mjs';
import { vista } from '../chrome/vista.mjs';

const scope = {url:'https://demo.test/modulo',name:'Città',role:'textbox',field:'city',type:'type'};
function storage() {
  const values = {};
  return {
    async setAccessLevel({accessLevel}) { assert.equal(accessLevel,'TRUSTED_CONTEXTS'); },
    async set(obj) { Object.assign(values,obj); },
    async get() { return structuredClone(values); },
    async remove(key) { delete values[key]; },
  };
}

test('PR01 seconda conferma obbligatoria e nessun dato digitato in storage', async()=>{
  const area = storage(), p = permessiCampo(area);
  await assert.rejects(p.salva(scope,false),{ message:'permission' });
  assert.equal(await p.consente(scope),false);
  await p.salva({...scope,text:'privato'},true);
  assert.equal(await permessiCampo(area).consente(scope),true);
  assert.doesNotMatch(JSON.stringify(await area.get()),/privato|modulo|city/);
});
test('PR02 origine esatta, pagina, identità, nome e ruolo delimitano Sempre', async()=>{
  const p = permessiCampo(storage());
  await p.salva(scope,true);
  for (const change of [{url:'https://other.test/modulo'},{url:'https://demo.test:8443/modulo'},
    {url:'https://demo.test/altro'},{field:'province'},{name:'Regione'},{role:'searchbox'}]) {
    assert.equal(await p.consente({...scope,...change}),false,JSON.stringify(change));
  }
});
test('PR03 nessun sempre per gesto, nome ambiguo o campo privo di identità',async()=>{
  const p = permessiCampo(storage());
  await p.salva(scope,true);
  for (const change of [{type:'press'},{field:null},{field:''},{name:''}]) {
    assert.equal(await p.consente({...scope,...change}),false);
    await assert.rejects(p.salva({...scope,...change},true),{ message:'permission' });
  }
});
test('PR04 revoca selettiva persistente, verificata anche su una nuova istanza',async()=>{
  const area = storage(), p = permessiCampo(area), other = {...scope,name:'Provincia',field:'province'};
  await p.salva(scope,true);
  await p.salva(other,true);
  const items = await p.elenca();
  assert.equal(items.length,2);
  await p.revoca(items.find(x=>x.name===scope.name).key);
  assert.equal(await permessiCampo(area).consente(scope),false);
  assert.equal(await p.consente(other),true);
  assert.equal((await p.elenca()).length,1);
});
test('PR05 consumo immediato anche su errore, cambio chat o rimozione',()=>{
  const a = allegatoSingolo();
  a.scegli(scope);
  assert.equal(a.presente(),true);
  assert.deepEqual(a.consuma(),scope);
  assert.equal(a.consuma(),null);
  a.scegli(scope);
  a.annulla();
  assert.equal(a.consuma(),null);
});
test('PR06 valori richiesto e riletto separati anche in caso di esito erroneamente positivo',()=>{
  const command = {type:'type',text:'Trento',name:'Destinazione',url:'https://treni.example/cerca'};
  for (const [actual,verified] of [['Trieste',false],['Trento',true],['',false],['<i>altro</i>',false]]) {
    const proof = provaAzione(command,{verified:true,actual});
    assert.equal(proof.verified,verified);
    assert.equal(proof.requested,'Trento');
    assert.equal(proof.actual,actual);
    for (const it of [true,false]) {
      const html = vista({it,screen:verified?'ok':'changed',proof,model:'GPT-5',messages:[],draft:'',title:'Chat',site:'treni.example'});
      assert.match(html,it ? /Richiesto/ : /Requested/);
      assert.match(html,it ? /Riletto/ : /Read back/);
      assert.match(html,/<b>Trento<\/b>/);
      if (actual==='Trieste') assert.match(html,/<b>Trieste<\/b>/);
      if (actual.startsWith('<')) assert.match(html,/&lt;i&gt;altro/);
      // A cose fatte si dice solo ciò che TALOS ha fatto: una pagina può inviare da sola (con fetch o al change).
      if (verified) assert.ok(html.includes('<p class="hint">'+(it ? 'TALOS non ha premuto Invia.' : 'TALOS did not press Submit.')+'</p>'),it+' '+actual);
      assert.doesNotMatch(html,/non è stato inviato|was not submitted/);
    }
  }
  assert.equal(provaAzione(command,{verified:true}).verified,false);
  assert.equal(provaAzione(command,{verified:false,actual:'Trento'}).verified,false);
});
test('PR07 il risultato di una seconda scrittura non cancella la rilettura della prima',()=>{
  const cmd={type:'type',url:'https://demo.test/',name:'Destinazione',text:'Trento'};
  const html=vista({it:true,screen:'changed',model:'GPT-5',messages:[],draft:'',title:'Chat',site:'demo.test',
    history:[provaAzione({...cmd,name:'Partenza',text:'Verona'},{actual:'Verona',verified:true})],
    proof:provaAzione(cmd,{actual:'Trieste',verified:false})});
  assert.match(html,/Partenza/);
  assert.equal((html.match(/<b>Verona<\/b>/g)||[]).length,2);
  assert.match(html,/<b>Trieste<\/b>/);
});
test('PR08 la carta di scrittura non promette che il modulo resti fermo', ()=>{
  for (const screen of ['ask','writing','checking']) for (const it of [true,false]) {
    const html = vista({it,screen,action:{type:'type',name:'Destinazione',text:'Trento',field:null},
      model:'GPT-5',messages:[],draft:'',title:'Chat',site:'treni.example'});
    assert.equal((html.match(/<p class="hint">/g)||[]).length,1);
    // Le due frasi stanno su una riga a 380 px come quella del bozzetto B (314 px utili): la carta non cresce.
    assert.ok(html.includes('<p class="hint">'+(it ? 'TALOS non preme Invia; la pagina potrebbe farlo.'
      : 'TALOS does not press Submit; the page might.')+'</p>'),screen+' '+it);
    assert.doesNotMatch(html,/non verrà inviato|will not be submitted/);
  }
});

test('PR09 un valore cambiato dalla pagina non si intitola Verificato', () => {
  const proof = provaAzione({type:'type',text:'Trento',name:'Destinazione',url:'https://treni.example/'},{verified:true,actual:'Trieste'});
  for (const it of [true,false]) {
    const html = vista({it,screen:'changed',proof,model:'GPT-5',messages:[],draft:'',title:'Chat',site:'treni.example'});
    assert.match(html, it ? /Non verificato/ : /Not verified/);
    assert.doesNotMatch(html.replace(/Non verificato|Not verified/g,''), it ? /Verificato/ : /Verified/);
  }
});

test('PR10 ricontrollo sulla carta: segreto per sempre, valore cambiato accorciato, allo scadere resta l\'ultimo stato', () => {
  const nuova = () => provaAzione({type:'type',text:'Trento',name:'Città',url:'https://demo.test/'},{verified:true,actual:'Trento'});
  const carta = (proof,it) => vista({it,screen:'ok',proof:{...proof,guardia:1},model:'GPT-5',messages:[],draft:'',title:'Chat',site:'demo.test'});
  // «Mostra password»: segreto, poi di nuovo testo col valore della persona. Il valore non arriva mai alla carta.
  const p = nuova();
  aggiornaRicontrollo(p,{id:1,stato:'segreto'});
  aggiornaRicontrollo(p,{id:1,stato:'cambiato',valore:'Segreto-9'});
  assert.deepEqual([p.ricontrollo.stato,'valore' in p.ricontrollo,p.actual],['segreto',false,null]);
  for (const it of [true,false]) {
    const html = carta(p,it);
    assert.doesNotMatch(html,/Segreto/);
    assert.match(html,it ? /Non disponibile/ : /Unavailable/);
    assert.match(html,it ? /Il campo è diventato segreto\./ : /The field became secret\./);
  }
  const q = nuova();
  aggiornaRicontrollo(q,{id:1,stato:'cambiato',valore:'Trieste di Monfalcone'});
  for (const it of [true,false]) assert.ok(carta(q,it).includes(it ? 'La pagina l\'ha cambiato in: «Trieste di Mo…»' : 'The page changed it to: "Trieste di Mo…"'));
  // Fine dei 30 s: nessuna frase in più, resta l'ultimo stato.
  for (const [r,it_,en] of [[{stato:'ok',fine:true},'Riletto: corrisponde. Ricontrollo all\'invio.','Read back: matches. I\'ll recheck on submit.'],
    [{stato:'ok',invio:true,fine:true},'All\'invio: ancora corrisponde.','On submit: still matches.']]) {
    const v = nuova();
    aggiornaRicontrollo(v,r);
    assert.ok(carta(v,true).includes(it_), it_);
    assert.ok(carta(v,false).includes(en), en);
    assert.doesNotMatch(carta(v,true)+carta(v,false),/Ricontrollo finito|Recheck finished/);
  }
});

test('PR11 navigazione: le prove tenute nel filo sono chiuse e non offrono più «Rileggi ora»', () => {
  const nuova = () => ({...provaAzione({type:'type',text:'Trento',name:'Città',url:'https://demo.test/'},{verified:true,actual:'Trento'}),guardia:1});
  const carta = (proof,it) => vista({it,screen:'ok',proof,model:'GPT-5',messages:[],draft:'',title:'Chat',site:'demo.test'});
  const vecchia = nuova(), ultima = nuova();
  for (const it of [true,false]) assert.ok(carta(ultima,it).includes(it ? 'Rileggi ora' : 'Read again'), 'prova aperta');
  const tenute = chiudiProve([vecchia],ultima);
  assert.deepEqual(tenute,[vecchia,ultima]);
  assert.deepEqual(tenute.map(p => p.chiusa),[true,true]);
  for (const it of [true,false]) assert.doesNotMatch(carta(ultima,it)+carta(vecchia,it),/Rileggi ora|Read again/);
  assert.deepEqual(chiudiProve(undefined,null),[]);
});
