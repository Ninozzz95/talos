/*
 * EV-1 (Evolution spenta, 16/12/2026): l'albero finto del servizio HA il punto d'avvio di Evolution, come l'albero vero e il pacchetto.
 * Così la prova vede se il guscio lo carica con `--import` anche a Evolution spenta: se gira, lo scrive accanto a `PROVA_USCITA`.
 */
import { appendFileSync } from 'node:fs';

if (process.env.PROVA_USCITA) appendFileSync(process.env.PROVA_USCITA + '.evoluzione', 'caricato\n');
