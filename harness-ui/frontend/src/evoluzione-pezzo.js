/* Evolution on request (0.2.10): the entry of the piece `/evoluzione-pezzo.js`. Everything that only Evolution uses lives
   behind it — the eleven `components/evoluzione*.js` and `legacy/evoluzione-nel-monolite.js` — and `app.js` downloads it with
   an `import()` only when `GET /api/v1/sessions` says `evoluzione: true` (`legacy/evoluzione-a-richiesta.js`). With Evolution
   off the piece is never asked for. Its styles are the sibling entry `/evoluzione-pezzo.css`. */
export { creaEvoluzioneUiDelMonolite, sincronizzaEvoluzioneDaElenco } from './legacy/evoluzione-nel-monolite.js';
export { sintesiSessione } from './components/evoluzione-gestione.js';
