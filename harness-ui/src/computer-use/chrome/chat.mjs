import { allineaSessioneDaFuori } from '../../iscrizione-sessione.mjs';

// Solo la proiezione visibile della conversazione, mai il giornale grezzo del desktop.
export function collegaChat({ registry, send, share, turns = new Map() }) {
  let selected, unsubscribe, timer, sending = false, closed = false, current;
  const messages = [];
  const roots = () => registry.elenca().filter(x => !x.padreId && !x.passoWorkflow && !x.taskId?.startsWith('automazione:'));
  let selection = 0, lastRevision = 0;
  const clip = text => ({text:text.slice(0,1600),truncated:text.length>1600});
  const check = () => {
    if (closed || !selected || !registry.impostazioniCorrenti(selected)) throw Error('session');
  };
  function view(accepted = false) {
    clearTimeout(timer);
    timer = null;
    if (closed || !selected) return;
    const cfg = registry.impostazioniCorrenti(selected);
    if (!cfg) return send('error',{code:'session'});
    send('view',{id:selected,accepted,model:cfg.modello ?? '',permissions:cfg.permessi ?? '',
      overrides:cfg.permessiPerAttrezzo ?? {},mode:cfg.modalitaOperativa,
      busy:registry.statoPerIlBattito(selected)?.lavora === true, messages:messages.slice(-20)});
  }
  function onEvent(e) {
    if (e.type === 'RunStarted' && !e.input?.origine && !e.input?.rispostaDomanda) {
      const text = e.input?.bolla?.testo ?? e.input?.consegna;
      const turn = turns.get(selected);
      if (typeof text === 'string') {
        const site = turn?.shared && !turn.marked ? new URL(turn.shared.target.url).host : null;
        if (site) turn.marked = true;
        messages.push({role:'user',...clip(text),...(site ? {site} : {})});
      }
    } else if (e.type === 'TextMessageStart' && e.role === 'assistant') {
      current = {role:'assistant',text:''};
      messages.push(current);
    } else if (e.type === 'TextMessageContent' && current) {
      if (!current.truncated) Object.assign(current,clip(current.text+e.delta));
    } else if (e.type === 'RunError') {
      current = null;
      messages.push({role:'error'});
    } else if (e.type === 'TextMessageEnd') current = null;
    if (messages.length > 20) messages.shift();
    if (!timer) timer = setTimeout(view,60);
  }
  async function receive(type,data) {
    const keys = Object.keys(data);
    if (closed) throw Error('offline');
    if (type === 'hello' && !keys.length) {
      send('sessions',{items:roots().slice(0,200).map(x=>({id:x.sessionId,name:(x.nome||x.taskId||x.sessionId).slice(0,100)}))});
      return;
    }
    if (type === 'select' && keys.length === 1 && !sending && roots().some(x=>x.sessionId===data.id)) {
      const n = ++selection;
      unsubscribe?.();
      selected = null;
      await allineaSessioneDaFuori(registry,data.id,{scrivere:false});
      if (closed || selection !== n) return;
      selected = data.id;
      messages.length = 0;
      current = null;
      unsubscribe = registry.iscriviti(selected,onEvent);
      view();
      return;
    }
    check();
    if (type === 'stop' && !keys.length) {
      if (sending) sending.abort();
      else {
        turns.get(selected)?.stop();
        registry.ferma(selected);
      }
      view();
      return;
    }
    if (type !== 'send' || sending || keys.some(k=>!['text','target'].includes(k))
        || typeof data.text !== 'string' || !data.text.trim() || data.text.length > 12000) throw Error('message');
    const id = selected;
    if (data.target) {
      if (!Number.isSafeInteger(data.target.rev) || data.target.rev <= lastRevision) throw Error('changed');
      lastRevision = data.target.rev;
    }
    if (turns.has(id) || registry.statoPerIlBattito(id)?.lavora) throw Error('busy');
    sending = new AbortController();
    const controller = sending, {signal} = controller;
    try {
      const lease = await allineaSessioneDaFuori(registry,id,{scrivere:true});
      if (lease?.stato === 'altrove') throw Error('busy');
      if (registry.staChiudendoIlGiro?.(id)) await registry.attendiFuoriDallaFinestra(id);
      signal.throwIfAborted();
      const shared = data.target ? await share(data.target,signal) : null;
      signal.throwIfAborted();
      check();
      const turn = { shared,signal,stop() {
        turn.shared = null;
        controller.abort();
      }};
      const finish = () => {
        turn.stop();
        if (turns.get(id) === turn) turns.delete(id);
        if (!closed && selected === id) view();
      };
      turns.set(id,turn);
      try {
        const result = registry.resume(id,data.text,[],{
          paginaBrowser:shared?.page ?? null, onConclusioneFn:finish, autore:'persona', dispositivoDelGiro:null,
        });
        if (!result || result.erroreAvvio) throw Error('session');
      } catch (e) { finish(); throw e; }
      view(true);
    } finally { sending = false; }
  }
  return { receive, close() { closed = true; if (sending) sending.abort(); clearTimeout(timer); unsubscribe?.(); } };
}
