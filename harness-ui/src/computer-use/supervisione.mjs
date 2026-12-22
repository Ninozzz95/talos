import { pianoDallaFrase } from './attrezzo.mjs';
import { azioneHud, creaHud } from './barra-supervisione.mjs';
import { tettoDallaFrase } from './protezioni.mjs';

const errore = status => Object.assign(new Error('Computer use request unavailable'), { status });
const identificatore = x => typeof x === 'string' && x.length > 0 && x.length <= 256;
const annullata = { status: 'cancelled' };
const azioni = ['once', 'remember', 'cancel'];
const decisioniPagamento = ['cancel','take','approve'];

// La carta esiste soltanto mentre il registro ha QUESTA domanda. Nel journal
// restano gli identificativi e l'esito, mai una seconda copia della richiesta.
export function creaSupervisione({ esp, registro, prepara, modello, acceso, pendente, rispondi, accoda, ferma, richiedi }) {
  let corrente = null, barra = null;
  let revision = 0;
  const pubblica = (sessione, tipo, dati) => {
    try { sessione.emetti?.('talos.computer-use-' + tipo, { version: 1, at: new Date().toISOString(), ...dati }); }
    catch { /* la finestra può essere stata chiusa */ }
  };
  function chiudi(c = corrente) {
    if (!c || corrente !== c) return;
    corrente = null;
    if (!c.payment) pubblica(c.sessione, 'stato', { ...c.ids, phase: 'closed', revision: ++revision });
  }
  function viva(c) {
    if (!c || corrente !== c || c.invalida()) return false;
    const d = pendente(c.ids.sessionId);
    return d?.tipo === 'domanda' && d.requestId === c.ids.requestId && d.toolCallId === c.ids.toolCallId;
  }
  function istantanea() {
    if (!viva(corrente) || corrente.payment) return barra?.istantanea() ?? null;
    return structuredClone({ version: 1, phase: 'consent', ...corrente.ids, card: corrente.card });
  }
  async function comanda(body) {
    const c = corrente;
    if (azioneHud(body?.action) && !(c?.payment && body.action === 'take')) {
      if (!barra) throw errore(409);
      return barra.comanda(body);
    }
    const scelte = c?.payment ? decisioniPagamento : azioni;
    if (!body || Object.keys(body).length !== 7 || !scelte.includes(body.action) || !identificatore(body.commandId)
      || !Number.isSafeInteger(body.expectedRevision) || !body.payload || Array.isArray(body.payload) || Object.keys(body.payload).length !== 1
      || ![body.sessionId, body.runId, body.toolCallId, body.payload.requestId].every(identificatore)) throw errore(400);
    if (!viva(c) || c.busy || c.ids.revision !== body.expectedRevision || c.ids.sessionId !== body.sessionId
      || c.ids.runId !== body.runId || c.ids.toolCallId !== body.toolCallId || c.ids.requestId !== body.payload.requestId) throw errore(409);
    const { action, commandId } = body;
    if (c.payment) {
      if (barra?.istantanea()?.revision !== c.ids.revision || c.usati.has(commandId)) throw errore(409);
      if (action === 'approve' && c.payment.blocked) throw errore(403);
      c.usati.add(commandId);
    } else if (action !== 'cancel' && (c.card.blocked || (action === 'remember' && !c.card.remember))) throw errore(403);
    c.busy = true;
    const traccia = status => pubblica(c.sessione, 'comando', { ...c.ids, commandId, action, status });
    try {
      if (!c.payment && action !== 'cancel') {
        const controllo = await prepara(c.modelId);
        if (!viva(c) || controllo.ready !== true || controllo.model?.provider !== c.card.model?.provider
          || controllo.model?.local !== c.card.model?.local) throw errore(409);
      }
      const { sessionId, requestId } = c.ids;
      // L'indice viene dal contratto della carta, indipendente dalla lingua.
      const option = c.options[scelte.indexOf(action)];
      if (!identificatore(option?.label)) throw errore(409);
      c.scelta = option.label;
      const risposta = { requestId, status: 'answered', answers: { computer_use: c.scelta } };
      traccia('accepted');
      const esito = await (c.scrittura = rispondi(sessionId, requestId, risposta));
      if (esito?.ok !== true) throw errore(409);
      traccia('applied');
      return { status: 'applied', commandId, revision: c.ids.revision };
    } catch (e) {
      c.scelta = null;
      c.busy = false;
      traccia('rejected');
      throw e;
    }
  }

  const avvolgi = host => async (nome, args, op = {}) => {
    if (!esp.attiva() || nome !== 'computer_use' || (op.fase ?? 'esegui') !== 'esegui') return host(nome, args, op);
    const { sessione, segnale, toolCallId } = op;
    const { sessionId, giroId: runId, testoDellaPersona: testo } = sessione ?? {};
    const blocco = { ok: false, outcome: 'blocked', testo: 'Computer use is not ready. Check permissions on this PC. Do not retry.' };
    if (![sessionId, runId, toolCallId].every(identificatore) || !testo || !acceso() || !segnale || segnale.aborted
      || ['lettura','ricerca'].includes(op.livelloAccesso)) return blocco;
    const start = esp.leggi().revision;
    const modelId = modello(sessionId);
    const generation = registro.generazione();
    let interrotta = false;
    const invalida = () => {
      if (!interrotta && (segnale.aborted || !acceso() || esp.leggi().revision !== start || modello(sessionId) !== modelId
        || registro.generazione() !== generation)) interrotta = true;
      return interrotta;
    };
    const r = await prepara(modelId);
    if (invalida()) return blocco;
    pubblica(sessione, 'prova', { toolCallId, runId, source: 'readiness', outcome: r.ready ? 'ready' : 'blocked',
      vision: r.vision, helper: r.helper, brake: r.brake, overlay: r.overlay });
    let dati = null;
    const usati = new Set();
    const chiediDomanda = async (questions, payment) => {
      if (payment) {
        const q = questions[0];
        if (!hud?.paymentReceipt || corrente || invalida() || q.id !== 'computer_use'
          || q.options.length !== (payment.blocked ? 2 : 3)) return annullata;
        const attesa = sessione.chiediDomanda(questions);
        const p = pendente(sessionId);
        if (!p?.requestId || p.toolCallId !== toolCallId || p.tipo !== 'domanda') {
          sessione.ritiraDomanda?.();
          return annullata;
        }
        const ids = { sessionId,runId,toolCallId,requestId:p.requestId,revision:++revision };
        const c = { ids,sessione,payment,invalida,options:q.options,usati };
        corrente = c;
        const timer = setInterval(() => {
          if (corrente === c && (invalida() || hud.istantanea()?.revision !== ids.revision)) sessione.ritiraDomanda?.();
        },100);
        timer.unref?.();
        let scelta;
        try {
          hud.mostraPagamento('requested',payment,ids);
          const esito = await attesa;
          if (!c.scelta || esito?.status !== 'answered' || esito.answers?.computer_use !== c.scelta
            || (await c.scrittura)?.ok !== true || invalida() || hud.istantanea()?.revision !== ids.revision) return annullata;
          scelta = c.scelta;
          return esito;
        } finally {
          clearInterval(timer);
          chiudi(c);
          hud.mostraPagamento(scelta && scelta === q.options[2]?.label ? 'authorized' : null);
        }
      }
      if (!dati) return sessione.chiediDomanda(questions);
      const d = dati;
      dati = null;
      const q = questions[0];
      if (corrente || invalida() || q.id !== 'computer_use' || q.options.length !== 3) return annullata;
      const attesa = sessione.chiediDomanda(questions);
      const p = pendente(sessionId);
      if (!p?.requestId || p.toolCallId !== toolCallId) return attesa.then(() => annullata);
      const nomi = v => (v ?? []).map(x => x.nome);
      const app = nomi(d.app), domini = nomi(d.domini);
      const card = { testo, app, domini, model: r.model, tetto: d.posso?.tetto ?? null, blocked: !r.ready,
        finestra: d.finestra ?? null, programmi: q.options[0].preview ?? null, accessi: (d.accessi ?? []).map(x => x.dominio),
        remember: Boolean(app.length || domini.length) && !domini.some(x => /^(?!https?:)[a-z][a-z0-9+.-]*:/iu.test(x)) };
      const ids = { sessionId, runId, toolCallId, requestId: p.requestId, revision: ++revision };
      const c = { ids, card, sessione, modelId, invalida, options: q.options, scelta: null, busy: false };
      corrente = c;
      pubblica(sessione, 'stato', { ...ids, phase: 'consent' });
      const stop = () => { if (corrente === c) sessione.ritiraDomanda?.(); };
      const timer = setInterval(() => { if (invalida()) stop(); }, 100);
      timer.unref?.();
      try {
        const esito = await attesa;
        // Una risposta generica (anche da un dispositivo collegato) non dà
        // accesso al PC. L'approvazione passa dal comando locale correlato.
        if (invalida() || !c.scelta || esito?.answers?.computer_use !== c.scelta) return annullata;
        return esito;
      } finally { clearInterval(timer); chiudi(c); }
    };
    if (!r.ready) {
      if (sessione.chiediDomanda && !corrente) {
        const piano = pianoDallaFrase(testo);
        const voci = a => a.map(nome => ({ nome }));
        dati = { app: voci(piano.app), domini: voci(piano.domini), posso: { tetto: tettoDallaFrase(testo) } };
        const it = sessione.lingua === 'it';
        const question = it ? 'Il PC non è pronto' : 'This PC is not ready';
        const labels = it ? ['Permessi','Completa la preparazione','Annulla'] : ['Permissions','Finish setup','Cancel'];
        await chiediDomanda([{ id: 'computer_use', header: 'TALOS', question,
          options: labels.map(label => ({ label, description: question })) }]);
      }
      return blocco;
    }
    if (barra) return blocco;
    const hud = esp.leggi().floatingBar === true ? creaHud({
      ids: { sessionId, runId, toolCallId, revision: ++revision }, richiedi, accoda, ferma, locale: r.model?.local === true,
      scaduto: invalida, nuovaRevisione: () => ++revision, privateHandoff: esp.leggi().privateHandoff === true,
      liveSteering: esp.leggi().liveSteering === true,
      paymentReceipt: esp.leggi().paymentReceipt === true,
      sendReview: esp.leggi().sendReview === true, alwaysConfirmSend: esp.leggi().alwaysConfirmSend !== false,
      pubblica: (tipo, stato) => pubblica(sessione, tipo, stato),
    }) : null;
    if (hud) barra = hud;
    try {
      return await host(nome, args, { ...op, sessione: { ...sessione, chiediDomanda, hud,
        ...(hud && sessione.chiediModello && { async chiediModello(opzioni) {
          let usage;
          try {
            const risposta = await sessione.chiediModello(opzioni);
            usage = risposta?.usage;
            return risposta;
          } catch (e) { usage = e?.usage; throw e; }
          finally { hud.consumo(usage); }
        } }),
        preparaConsenso(d) { dati = d; },
        fermato: () => invalida() ? 'permesso-ridotto' : sessione.fermato?.() ?? null,
      } });
    } finally {
      if (hud) { hud.chiudi(); barra = null; }
    }
  };
  function spegniBarra() {
    if (barra) barra.chiudi();
    else if (richiedi) void richiedi('chiudi', {}).catch(() => {});
  }
  return { avvolgi, pubblica, chiudi, istantanea, comanda, spegniBarra };
}
