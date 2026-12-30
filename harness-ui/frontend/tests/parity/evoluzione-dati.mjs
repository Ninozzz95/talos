// Dati dimostrativi del 14/12 per il banco visivo. Non importati dal prodotto.
import testi from '../../src/i18n/testi/evoluzione.js'

const telefono = matchMedia('(max-width: 860px)').matches
Object.assign(testi.it, {
  'surface.assistant': 'TALOS · esempio offline',
  'cap.demo.nas': 'Il pannello del NAS ({dominio})',
  'cap.demo.nasRestart': 'Riavviare un servizio del NAS',
  'cap.demo.monitor': telefono ? 'Le tue attività e la pagina api.example.com ogni 5 minuti'
    : 'Le tue attività; la pagina api.example.com ogni 5 minuti',
  'cap.demo.restart': telefono ? 'Riavviare un servizio. Ti chiede il permesso ogni volta'
    : 'Riavviare un servizio: ti chiede il permesso ogni volta',
  'cap.demo.workouts': 'Gli allenamenti che inserisci',
  'cap.demo.week': 'Mostra il diario della settimana',
})
Object.assign(testi.en, {
  'cap.demo.nas': 'The NAS dashboard ({dominio})',
  'cap.demo.nasRestart': 'Restart a NAS service',
  'cap.demo.monitor': 'Your tasks and the page api.example.com every 5 minutes',
  'cap.demo.restart': 'Restart a service. Asks for your permission every time',
  'cap.demo.workouts': 'The workouts you enter',
  'cap.demo.week': 'Shows your weekly diary',
})
