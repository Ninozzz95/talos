import { createServer } from 'node:tls';
import { opzioniTls } from './host.mjs';
import { decodifica, incornicia, sequenza } from './protocollo.mjs';
import { datiPagina, eseguiChrome, sitoApprovato } from './compito.mjs';
import { collegaChat } from './chat.mjs';

// Hermes 11/12/2026 browser/launcher.py:4-5,284,437 lancia un profilo dedicato.
// Per la scheda scelta da una persona il nostro indirizzo è la pipe del pannello già aperto.
export const estensioneChrome = (env = process.env) => env.TALOS_ESTENSIONE_CHROME === '1';

// `turns` si può passare da fuori solo per le prove, come in collegaChat: i turni del pannello restano di questo ponte.
export function creaPonteChrome({ turns = new Map() } = {}) {
  let server, port, policy, busy = false;
  function open(socket,registry) {
    if (port) return socket.destroy();
    const connection = new AbortController();
    const validate = sequenza('panel');
    let seq = 0, id = 0, waiting, chat;
    const shutdown = () => {
      if (connection.signal.aborted) return;
      connection.abort();
      chat?.close();
      if (port?.socket === socket) port = null;
      socket.destroy();
    };
    socket.on('error',shutdown).on('close',shutdown).on('end',shutdown);
    socket.setTimeout(5000,shutdown);
    const send = (type,data) => {
      if (connection.signal.aborted) return;
      try {
        if (socket.writableLength > 524288) return shutdown();
        socket.write(incornicia({v:1,seq:++seq,type,data}));
      } catch { shutdown(); }
    };
    function request(command,signal) {
      if (waiting) return Promise.reject(Error('busy'));
      const deadline = AbortSignal.any([connection.signal,AbortSignal.timeout(command.op==='approve'?180000:10000),signal].filter(Boolean));
      return new Promise((resolve,reject) => {
        deadline.throwIfAborted();
        const n = ++id;
        const cancel = () => {
          waiting = null;
          send('cancel',{id:n});
          reject(Error('stop'));
        };
        deadline.addEventListener('abort',cancel,{once:true});
        waiting = {id:n,finish(data) {
          deadline.removeEventListener('abort',cancel);
          waiting = null;
          if (data.error) reject(Error(data.error));
          else resolve(data.value);
        }};
        send('request',{id:n,command});
      });
    }
    const token = {socket, shutdown, request, signal:connection.signal, ready:false};
    async function share(target,signal) {
      if (!policy?.enabled() || !await sitoApprovato(target.url,policy.places)) throw Error('site');
      const {items} = await request({op:'read',target},signal);
      if (!policy.enabled() || !await sitoApprovato(target.url,policy.places)) throw Error('site');
      // La nota di sistema della chat riceve solo l'origine canonica. Il contenuto rimane un dato dello strumento.
      const page = {via:'chrome',url:new URL(target.url).origin+'/',titolo:'Chrome'};
      return {page, target, token, testo:datiPagina(items,target.url)};
    }
    chat = collegaChat({registry,send,turns,share});
    const reader = decodifica(msg => {
      const {type,data} = validate(msg);
      if (type === 'hello') {
        if (Object.keys(data).length) throw Error('hello');
        socket.setTimeout(0);
        token.ready = true;
      }
      if (type === 'result') {
        if (!waiting || data.id !== waiting.id || !!data.error === !!data.value) throw Error('order');
        waiting.finish(data);
        return;
      }
      chat.receive(type,data).catch(e => {
        const code = ['site','busy','session','sensitive','changed'].includes(e?.message) ? e.message : 'message';
        send('error',{code});
      });
    });
    port = token;
    socket.on('data',chunk=>{ try {reader.push(chunk);} catch {shutdown();} });
  }

  function ascolta(config,registry) {
    return new Promise((resolve,reject)=>{
      const options = opzioniTls(config,true);
      server = createServer(options,socket=>open(socket,registry));
      server.on('error',reject);
      server.listen(options.path,resolve);
    });
  }

  function pagina(original) {
    return async args=>{
      if (args.pagina?.via !== 'chrome') return original ? original(args) : {ok:false,motivo:'No page shared.'};
      const turn = turns.get(args.sessionId);
      const share = turn?.shared;
      if (!share || share.token !== port || !policy.enabled() || !await sitoApprovato(share.target.url,policy.places)
          || args.segnale?.aborted || share.token.signal.aborted || turn.signal.aborted) return {ok:false,motivo:'Chrome page no longer shared.'};
      return {ok:true,url:share.page.url,titolo:'Chrome',testo:share.testo};
    };
  }

  function instrada(original) {
    return async (name,args,options={})=>{
      const {sessione={},fase='esegui'} = options;
      const turn = turns.get(sessione.sessionId);
      const explicit = /\bchrome\b/iu.test(sessione.testoDellaPersona ?? '')
        || /\bchrome\b/iu.test(args?.task ?? '') || args?.apps?.some?.(x=>/^chrome(?:\.exe)?$/iu.test(x));
      if (name !== 'computer_use' || (!turn && !explicit)) return original(name,args,options);
      if (fase !== 'esegui') return {ok:true,carta:false};
      const channel = port;
      if (!channel?.ready || busy || (turn && turn.shared?.token !== channel)) {
        return {ok:false,testo:'Chrome unavailable. Open TALOS in Chrome and share the tab. Do not retry on a desktop window.'};
      }
      busy = true;
      policy.sessioneAttiva?.segna(sessione.sessionId,true);
      try {
        return await eseguiChrome({...options,...policy,task:args?.task,request:channel.request,
          pannello:Boolean(turn?.shared),target:turn?.shared?.target,
          segnale:AbortSignal.any([options.segnale,channel.signal,turn?.signal].filter(Boolean))});
      } finally {
        policy.sessioneAttiva?.segna(sessione.sessionId,false);
        busy = false;
      }
    };
  }
  // giudice, 029: la preparazione del solo Chrome chiede se l'estensione ha detto «hello» su questo ponte (lo stesso `ready` di instrada).
  return { ascolta, pagina, instrada, connesso: () => port?.ready === true, collega(p) { policy = p; }, close() { port?.shutdown(); server?.close(); } };
}
