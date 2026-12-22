import { verificaAiutante } from './aiutante-mcp.mjs';

const schema = 'talos.computer-use-experience.v1';
const base = { schema, revision: 0, approvedExperience: false, permissionCenter: false, floatingBar: false, privateHandoff: false, liveSteering: false, paymentReceipt: false, sendReview: false, alwaysConfirmSend: true };
const opzionali = ['floatingBar','privateHandoff','liveSteering','paymentReceipt','sendReview','alwaysConfirmSend'];
const flags = v => typeof v?.approvedExperience === 'boolean' && typeof v.permissionCenter === 'boolean'
  && opzionali.every(k => !Object.hasOwn(v,k) || typeof v[k] === 'boolean');
const extra = v => opzionali.filter(k => Object.hasOwn(v,k)).length;
const privato = v => v.approvedExperience && v.permissionCenter && v.floatingBar === true && v.privateHandoff === true;
const guida = v => privato(v) && v.liveSteering === true;
const pagamento = v => guida(v) && v.paymentReceipt === true;
const revisioneInvio = v => pagamento(v) && v.sendReview === true;
// P07: la protezione degli invii è accesa di serie e si spegne solo col gesto esplicito della persona.
const sempre = v => v.alwaysConfirmSend !== false;
const errore = status => Object.assign(new Error('Invalid computer use settings'), { status });

export function creaEsperienza({ file, custode }) {
  if (!custode?.custodisce(file)) throw new TypeError('Expected a protected settings file');
  const leggi = () => {
    try {
      const v = JSON.parse(custode.testo(file));
      if (v?.schema === schema && Number.isSafeInteger(v.revision) && v.revision > 0 && flags(v)
        && Object.keys(v).length === 4 + extra(v)) return { ...base, ...v, privateHandoff: privato(v), liveSteering: guida(v), paymentReceipt: pagamento(v), sendReview: revisioneInvio(v), alwaysConfirmSend: sempre(v) };
    } catch { /* mai attivare un file illeggibile */ }
    return { ...base };
  };
  let coda = Promise.resolve();
  const attiva = () => {
    const v = leggi();
    return v.approvedExperience && v.permissionCenter;
  };
  function scrivi(body) {
    const p = coda.then(async () => {
      const gesto = Object.hasOwn(body ?? {},'confirmSendDisable');
      if (!flags(body) || !Number.isSafeInteger(body.expectedRevision) || Object.keys(body).length !== 3 + extra(body) + gesto
        || (gesto && (body.confirmSendDisable !== true || body.alwaysConfirmSend !== false))) throw errore(400);
      const attuale = leggi(), revision = attuale.revision;
      if (attuale.alwaysConfirmSend && body.alwaysConfirmSend === false && !gesto) throw errore(403);
      if (body.expectedRevision !== revision || revision === Number.MAX_SAFE_INTEGER) throw errore(409);
      const next = { schema, revision: revision + 1, approvedExperience: body.approvedExperience, permissionCenter: body.permissionCenter,
        floatingBar: body.floatingBar === true && body.approvedExperience && body.permissionCenter, privateHandoff: privato(body),
        liveSteering: guida(body), paymentReceipt: pagamento(body), sendReview: revisioneInvio(body),
        alwaysConfirmSend: !Object.hasOwn(body,'alwaysConfirmSend') ? attuale.alwaysConfirmSend : sempre(body) };
      await custode.scrivi(file, JSON.stringify(next) + '\n');
      return next;
    });
    coda = p.catch(() => {});
    return p;
  }
  return { leggi, attiva, scrivi };
}

export function modelloSulPc(endpoint, info) {
  try {
    const url = new URL(endpoint);
    return ['http:', 'https:'].includes(url.protocol) && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
      && !info?.remote && info?.sizeBytes > 0 && Boolean(info.quantization);
  } catch { return false; }
}

export function destinazioneModello(id, locale) {
  if (!id || typeof id !== 'string') return null;
  const via = id.split(':')[0];
  const nomi = new Map([['local','TALOS'], ['ollama','Ollama'], ['lmstudio','LM Studio'], ['chatgpt','ChatGPT'],
    ['openai','OpenAI'], ['anthropic','Anthropic'], ['google','Google'], ['openrouter','OpenRouter']]);
  const provider = id.includes(':') ? nomi.get(via) : 'OpenRouter';
  const local = via === 'local' || (['ollama','lmstudio'].includes(via) && !/cloud/iu.test(id) && locale === true);
  return provider ? { provider, local } : null;
}

async function prova(fn) {
  let timer;
  try {
    return await Promise.race([Promise.resolve().then(fn),
      new Promise(resolve => { timer = setTimeout(() => resolve(null), 12000); })]);
  } catch { return null; } finally { clearTimeout(timer); }
}

export async function leggiPreparazione({ acceso, modelId, vede, verifica = verificaAiutante, sensore, barra, locale }) {
  const attivo = acceso === true;
  const [cap, driver, input, overlay, localeCerto] = attivo ? await Promise.all([
    prova(() => modelId ? vede(modelId) : null), prova(() => verifica()),
    prova(() => sensore.ultimoInput()), prova(() => barra()), prova(() => locale?.(modelId)),
  ]) : [];
  const model = destinazioneModello(modelId, localeCerto);
  const vision = Boolean(model) && cap === true;
  const helper = driver?.ok === true;
  const armed = attivo && await prova(() => sensore.gancio()) === true;
  const brake = Number.isFinite(input) && input >= 0;
  return { version: 1, acceso: attivo, vision, unknown: !model || typeof cap !== 'boolean',
    model, helper, signature: helper && driver.signature === true,
    reason: driver?.reason ?? null, brake, armed, overlay: overlay === true, audio: false,
    ready: attivo && vision && helper && brake && overlay === true };
}
