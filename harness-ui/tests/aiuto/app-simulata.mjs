/*
 * L'app simulata del banco del computer use (CU-V0): la FixtureApp di Freefall come aiutante MCP finto. Sta qui e non nel banco perché la
 * usano anche le prove, e `benchmarks/` non esce nel repo pubblico (22/12/2026). Il banco `benchmarks/computer-use/banco.mjs` la importa.
 */
import { performance } from 'node:perf_hooks';

const AZIONI_D_INGRESSO = new Set(['click', 'type_text', 'press_key', 'hotkey', 'scroll', 'set_value', 'drag']);
const CAMPO = { x: 40, y: 100, w: 400, h: 48 }; const ETICHETTA = { x: 40, y: 220, w: 360, h: 16 }; const CASELLA = { x: 40, y: 260, w: 200, h: 20 };
export const PULSANTE = { x: 460, y: 100, w: 160, h: 48 };
const FINESTRA = { window_id: 101, pid: 4242, app_name: 'Notepad.exe', title: 'Fixture - Blocco note', bounds: { x: 0, y: 0, width: 1280, height: 720 }, z_index: 5, is_on_screen: true, minimized: false };

export const dormi = (ms) => new Promise((ok) => { if (ms > 0) setTimeout(ok, ms); else setImmediate(ok); });

/** La FixtureApp di Freefall (`bench_speed.py:160-247`) come aiutante MCP finto: stato, albero UIA e cattura che cambia col suo stato. */
export function appSimulata({ ackMs = 20, catturaMs = 0, orologio = () => performance.now() } = {}) {
  const app = { query: '', result: 'No search yet', focused: false, findOpen: false, scrolled: 0, aCapo: false, versione: 0 };
  const azioni = []; const chiamate = [];
  const immagine = () => {
    const b = Buffer.alloc(28);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
    b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'ascii'); b.writeUInt32BE(1280, 16); b.writeUInt32BE(720, 20); b.writeUInt32BE(app.versione >>> 0, 24);
    return { base64: b.toString('base64'), mime: 'image/png' };
  };
  const cornice = (r) => ({ x: r.x, y: r.y, w: r.w, h: r.h });
  const elementi = () => [
    { element_index: 1, element_token: 't1', role: 'Edit', label: 'Search', ...(app.query ? { value: app.query } : {}), frame: cornice(CAMPO) },
    { element_index: 2, element_token: 't2', role: 'Button', label: 'Search', frame: cornice(PULSANTE) },
    { element_index: 3, element_token: 't3', role: 'Text', label: app.result, frame: cornice(ETICHETTA) },
    { element_index: 4, element_token: 't4', role: 'CheckBox', label: 'A capo automatico', selected: app.aCapo, frame: cornice(CASELLA) },
  ];
  const cambia = () => { app.versione += 1; };
  const cerca = () => { app.result = app.query ? `Results for ${app.query}` : 'Type something first'; cambia(); };
  const dentro = (r, x, y) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  const ok = (dati = {}, img = null) => ({ ok: true, dati, immagine: img, errore: null });
  return {
    app, azioni, chiamate,
    async apri() { return { ok: true }; },
    compito() { return () => {}; },
    async chiama(nome, a = {}) {
      chiamate.push(nome);
      if (nome === 'list_windows') return ok({ windows: [FINESTRA] });
      if (nome === 'bring_to_front') return ok({ landed_on_target: true, target_hwnd: '0x65' });
      if (nome === 'debug_window_info') return { ok: false, dati: null, immagine: null, errore: 'debug_window_info is not in this fake' };
      if (nome === 'get_cursor_position') return ok({ x: 640, y: 360 });
      if (nome === 'get_screen_size') return ok({ width: 1280, height: 720 });
      if (nome === 'get_window_state') {
        await dormi(catturaMs);
        if (a.include_accessibility_tree === false) return ok({}, immagine());
        return ok({ window_title: FINESTRA.title, app_name: FINESTRA.app_name, window_bounds: FINESTRA.bounds, screenshot_width: 1280, screenshot_height: 720,
          elements: elementi() }, a.include_screenshot === false ? null : immagine());
      }
      await dormi(ackMs);
      if (a.element_token === 't4' || (nome === 'click' && dentro(CASELLA, a.x, a.y))) { app.aCapo = !app.aCapo; cambia(); }
      else if (nome === 'click' && a.element_token === 't2') cerca();
      else if (nome === 'click' && a.element_token === 't1') { app.focused = true; cambia(); }
      else if (nome === 'click' && Number.isFinite(a.x)) { app.focused = dentro(CAMPO, a.x, a.y); if (dentro(PULSANTE, a.x, a.y)) cerca(); else cambia(); }
      else if ((nome === 'type_text' || nome === 'set_value') && (a.element_token === 't1' || app.focused)) { app.query += String(a.text ?? a.value ?? ''); app.focused = true; cambia(); }
      else if (nome === 'hotkey' && /^(?:ctrl|control|cmd)$/iu.test(String(a.keys?.[0] ?? '')) && String(a.keys?.[1] ?? '').toLowerCase() === 'f') { if (!app.findOpen) { app.findOpen = true; cambia(); } }
      else if (nome === 'press_key' && String(a.key).toLowerCase() === 'f' && (a.modifiers ?? []).some((m) => /ctrl|control/iu.test(m))) { if (!app.findOpen) { app.findOpen = true; cambia(); } }
      else if (nome === 'press_key' && /^(?:enter|return)$/iu.test(String(a.key)) && app.focused) cerca();
      else if (nome === 'scroll') { app.scrolled += 1; cambia(); }
      if (AZIONI_D_INGRESSO.has(nome)) azioni.push({ nome, t: orologio() });
      return ok({});
    },
  };
}
