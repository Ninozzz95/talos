/*
 * 0.2.10, coda 149: un gettone attaccato a un a capo SCRITTO (`\n`, `\t`, `\r\n`, con una o più barre) restava visibile, e così mentre il
 *   testo arriva a pezzi. L'a capo scritto e quello vero sono ingressi diversi: prove separate. Tutti i valori sono finti, composti a pezzi.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { comandoPerIlRegistro, domandaPerIlDisco, formaDiSegretoNelTesto, oscuraFormeDiSegreto, oscuraFormeDiSegretoNellaProsa, oscuraPerStruttura, oscuraTestoInArrivo } from '../src/forme-di-segreto.mjs';

const A = ['A1b2C3d4E5f6', 'G7h8J9k0L1m2', 'N3p4Q5r6S7t8'].join('');
const SHA = ['0a1b2c3d4e', '5f60718293', 'a4b5c6d7e8', 'f901a2b3c4'].join('');
const B64 = Buffer.from(['utente', 'segréta'].join(':')).toString('base64');
const CORTO = Buffer.from(['u', 'pw'].join(':')).toString('base64');
/* nome: [davanti, corpo che non si deve vedere, dopo] */
const FORME = {
  github: ['gh' + 'p_', A, ''], openai: ['sk' + '-proj-', A + A, ''], slack: ['xo' + 'xb-', `123456789012-${A}`, ''],
  google: ['AI' + 'za', (A + A).slice(0, 35), ''], aws: ['AK' + 'IA', 'ABCDEFGH23456789', ''], hf: ['h' + 'f_', A, ''], npm: ['np' + 'm_', A, ''],
  jwt: ['ey' + 'JhbGciOiJIUzI1NiJ9.ey' + 'JzdWIiOiIxMjM0NTY3ODkwIn0.', A, ''], bearer: ['Bearer ', A, ''], basic: ['Basic ', B64, ''], token: ['token ', SHA, ''],
  password: ['password=', A, ''], json: ['api_key: "', A, '"'], variabile: ['OPENAI_API_KEY=', A, ''],
};
const SEPARATORI = { spazio: ' ', 'a capo vero': '\n', '\\n': '\\n', '\\t': '\\t', '\\r\\n': '\\r\\n', 'doppia barra': '\\\\n', 'quattro barre': '\\\\\\\\n' };
const siVede = (testo, corpo) => {
  for (let k = 0; k + 6 <= corpo.length; k += 1) if (testo.includes(corpo.slice(k, k + 6))) return true;
  return false;
};

for (const [nome, [davanti, corpo, dopo]] of Object.entries(FORME)) {
  test(`${nome}: si copre dopo ogni separatore, e il resto resta com'era`, () => {
    for (const [quale, s] of Object.entries(SEPARATORI)) {
      for (const coda of [' y', `${s}y`]) {
        const fuori = oscuraFormeDiSegreto(`x${s}${davanti}${corpo}${dopo}${coda}`);
        assert.equal(siVede(fuori, corpo), false, `${quale}: ${fuori}`);
        assert.ok(fuori.startsWith(`x${s}`), `${quale}: ${fuori}`);
      }
    }
  });
  test(`${nome}: a pezzi, nessuna spezzatura mostra sei caratteri del valore`, () => {
    for (const [quale, s] of Object.entries(SEPARATORI)) {
      const testo = `x${s}${davanti}${corpo}${dopo}${s}y`;
      for (let n = 1; n <= testo.length; n += 1) {
        const fuori = oscuraTestoInArrivo(testo.slice(0, n));
        assert.equal(siVede(fuori, corpo), false, `${quale}, ${n}: ${fuori}`);
      }
    }
  });
}

const SCHEMI = { Bearer: A, Basic: B64, token: SHA, 'Authorization: Bearer': 'corto', 'Authorization: Basic': CORTO, 'Authorization: token': 'corto7' };
for (const [schema, valore] of Object.entries(SCHEMI)) {
  test(`${schema}: il separatore dopo lo schema può essere un a capo vero o scritto`, () => {
    for (const [quale, s] of Object.entries({ ...SEPARATORI, misto: ' \\r\\n \n\\t' })) {
      const testo = `${schema}${s}${valore}`;
      assert.equal(oscuraFormeDiSegreto(`${testo} y`).includes(valore), false, quale);
      for (let n = 1; n <= testo.length; n += 1) {
        const fuori = oscuraTestoInArrivo(testo.slice(0, n));
        assert.equal(siVede(fuori, valore) || fuori.includes(valore), false, `${quale}, ${n}: ${fuori}`);
      }
    }
  });
}

test('a pezzi: 400 e 5.000 separatori fra la parola e il valore', () => {
  for (const davanti of ['Bearer', 'Basic', 'token', 'password=', '"api_key": ']) {
    for (const s of [' ', '\n', '\\n', '\\\\t']) {
      for (const n of [1, 290, 400, 5000]) {
        const fuori = oscuraTestoInArrivo(davanti + s.repeat(n) + A.slice(0, 15));
        assert.equal(siVede(fuori, A), false, `${davanti} ${JSON.stringify(s)} ${n}`);
      }
    }
  }
});

test('Basic: utente e password in base64 a ogni lunghezza; token: uno sha si copre, un percorso di parole no', () => {
  assert.equal(oscuraFormeDiSegreto(`Basic ${CORTO} y`), 'Basic [redacted] y');
  assert.equal(oscuraFormeDiSegreto(`token ${SHA} y`), 'token [redacted] y');
  const conBarre = ['aB3dE6fG9h', 'J2kL5mN8pQ', 'r4sT7uV0wX'].join('/');
  assert.equal(oscuraFormeDiSegreto(`token ${conBarre} y`), 'token [redacted] y');
  assert.equal(oscuraFormeDiSegreto('token src/components/button2/index.tsx y'), 'token src/components/button2/index.tsx y');
});

test('prosa e percorsi restano identici', () => {
  for (const testo of ['the bearer of bad news', 'the bearer\\nof bad news 2025', 'Basic auth', 'Basic authentication', 'basic access', 'token limits and token budget',
    'C:\\new\\hf_cartella', 'C:\\token\\note.txt', 'token\\new\\file.md', 'basic\\readme.md', 'D:\\temp\\npm_moduli', 'C:\\repos\\nuovo\\token\\readme.md']) {
    assert.equal(oscuraFormeDiSegreto(testo), testo);
    assert.equal(oscuraFormeDiSegretoNellaProsa(testo), testo);
    assert.equal(formaDiSegretoNelTesto(testo), null);
  }
});

test('la vista torna indietro byte per byte: barre pari e dispari, spazi rari, emoji', () => {
  for (const s of ['\\n', '\\\\n', '\\\\\\t', '\\\\\\\\r\\\\n', '\\', '\\\\', '\\x\\n\\']) {
    for (const mezzo of ['', '\u2000', '\u1680\u2000\u3000', '😀', '\ue000\ud83d']) {
      const testo = `uno${s}due${mezzo}${s}${s}tre${mezzo}`;
      assert.equal(oscuraFormeDiSegreto(testo), testo);
      const [davanti, corpo] = FORME.github;
      assert.equal(oscuraFormeDiSegreto(`${testo}\\n${davanti}${corpo}${s} ${testo}`), `${testo}\\n[redacted]${s} ${testo}`);
    }
  }
});

test('la domanda sul file: le forme vere dopo un a capo scritto sì, Basic e token da soli no', () => {
  for (const nome of ['github', 'openai', 'aws', 'jwt', 'bearer']) assert.notEqual(formaDiSegretoNelTesto(`x\\n${FORME[nome][0]}${FORME[nome][1]} y`), null, nome);
  assert.notEqual(formaDiSegretoNelTesto(`Bearer\\n${A}`), null);
  for (const testo of [`Basic ${B64}`, `x\\nBasic\\n${B64}`, `token ${SHA}`, `x\\ntoken\\n${SHA}`]) assert.equal(formaDiSegretoNelTesto(testo), null);
});

/* Giudice, 27/12: su un comando, dopo un a capo scritto si copre ESATTAMENTE ciò che si copre oggi dopo uno spazio o un a capo vero. */
const carta = (shell) => (testo) => oscuraFormeDiSegreto(testo, { soloLaChiave: true, shell, dubbio: false });
const registro = (shell) => (testo) => comandoPerIlRegistro(testo, shell);
const SHELL = [undefined, 'bash', 'powershell', 'cmd'];
test('i comandi: dopo un a capo scritto come dopo uno spazio o un a capo vero, nomi compresi', () => {
  const comandi = [];
  for (const [davanti, corpo, dopo] of Object.values(FORME)) {
    for (const q of ["'", '"', '']) comandi.push([(s) => `printf ${q}x${s}${davanti}${corpo}${dopo} fine${q} && altro-comando`, corpo]);
  }
  for (const davanti of ['Bearer', 'Authorization: Bearer', 'Authorization: Basic', 'password:', 'password=', '--password', 'token', 'Basic', 'curl -u']) {
    for (const q of ["'", '"', '']) comandi.push([(s) => `printf ${q}${davanti}${s}${A} fine${q} && altro-comando`, A]);
  }
  comandi.push([(s) => `echo "Authorization: Bearer${s}$(calcolatrice)" && altro-comando`, 'calcolatrice'], [(s) => `echo x${s}password=$(calcolatrice) && altro-comando`, 'calcolatrice']);
  let coperti = 0;
  for (const shell of SHELL) {
    for (const [dove, copri] of [['carta', carta(shell)], ['registro', registro(shell)]]) {
      for (const [comando, corpo] of comandi) {
        const oggi = [' ', '\n'].map((s) => copri(comando(s)));
        for (const s of ['\\n', '\\t', '\\r\\n', '\\\\n']) {
          const fuori = copri(comando(s));
          for (const pezzo of [corpo, 'fine', 'altro-comando']) {
            if (!comando(s).includes(pezzo)) continue;
            /* `password=\nV` è già coperto oggi nello stesso testo: l'a capo scritto fa parte del valore, che fra apici arriva alla chiusura
               («fine» compreso) e senza apici si ferma allo spazio. Visto il 27/12 col modulo di prima del lotto, in ogni shell. */
            const giaOggi = comando(s).includes(`password=${s}${corpo}`) && (pezzo === corpo || (pezzo === 'fine' && / fine['"]/u.test(comando(s))));
            assert.equal(siVede(fuori, pezzo) || fuori.includes(pezzo), !giaOggi && oggi.every((o) => siVede(o, pezzo) || o.includes(pezzo)), `${dove} ${shell} ${pezzo}: ${comando(s)} -> ${fuori}`);
          }
          if (!siVede(fuori, corpo)) coperti += 1;
        }
      }
    }
  }
  assert.ok(coperti > 500, String(coperti));
  for (const shell of SHELL) assert.ok(carta(shell)('echo bearer\n./scripts/deploy-production-v2.sh').includes('./scripts/deploy-production-v2.sh'));
});

test('i comandi: un percorso di Windows senza segreti esce identico', () => {
  for (const comando of ['C:\\temp\\new\\risultati.txt && altro', 'type "C:\\temp\\new\\risultati.txt" && altro', 'copy \\\\server\\nuovo\\r.txt C:\\token\\note.txt & dir C:\\new']) {
    for (const shell of SHELL) for (const copri of [carta(shell), registro(shell)]) assert.equal(copri(comando), comando);
  }
});

test('i comandi: quando un segreto c\'è cambia solo il suo tratto', () => {
  for (const shell of SHELL) {
    for (const copri of [carta(shell), registro(shell)]) {
      const comando = (v, s = '\\n') => `echo "😀 a\\\\\\\\b \\\\srv\\new\\x${s}${v} fine\\t😀" && type C:\\temp\\new\\r.txt`;
      const [github, password] = [FORME.github, FORME.password].map(([davanti, corpo]) => davanti + corpo);
      assert.equal(copri(comando(github)), comando('[redacted]'), `${shell}`);
      /* dopo un nome il valore finisce dove finisce oggi dopo uno spazio */
      const dopoLoSpazio = copri(comando(password, ' '));
      assert.ok(dopoLoSpazio.includes('\\x password=[redacted]'), dopoLoSpazio);
      assert.equal(copri(comando(password)), dopoLoSpazio.replace('\\x password=', () => '\\x\\npassword='), `${shell}`);
    }
  }
});

/* Lotto 1c, 27/12: i segni che mettiamo noi possono essere già scritti nel comando. Prima la lettura non si allineava e la chiave restava. */
const ESECUZIONE = ' [questo valore viene eseguito]';
const DUBBIO = '[la carta non riesce a leggere tutto questo comando: controllalo]';
const SEGNI = ['', '[redacted]', ESECUZIONE, ESECUZIONE.trim(), DUBBIO, '…', `[redacted]${ESECUZIONE}`, '[redac\ue000ed]', `\ue000\ue001${ESECUZIONE}`, `${ESECUZIONE}${DUBBIO}[redacted]…`];
const DOVE_STA_IL_SEGNO = {
  'nel mezzo': (segno, v) => `echo "a${segno} b\\t${v} fine" && altro-comando C:\\new`,
  'dopo un a capo scritto': (segno, v) => `echo "a\\n${segno}\\t${v} fine" && altro-comando`,
  'in testa': (segno, v) => `${segno}\necho x\\t${v} && altro-comando`,
  'due volte in testa': (segno, v) => `${segno}\n${segno}\necho x\\t${v} && altro-comando`,
  'in fondo': (segno, v) => `echo x\\t${v} && altro-comando${segno}`,
};
/* Giudice, 27/12: nel registro senza shell nota un avviso già scritto, che non segue un `[redacted]`, copre tutto il comando come prima. */
const AVVISO_DA_SOLO = /(?<!\[redacted\]) \[questo valore viene eseguito\]/u;
test('un segno già scritto nel comando non lascia vedere la chiave e non copre altro', () => {
  const chiave = FORME.github[0] + FORME.github[1];
  for (const shell of SHELL) {
    for (const [dove, copri] of [['carta', carta(shell)], ['registro', registro(shell)]]) {
      for (const [posto, comando] of Object.entries(DOVE_STA_IL_SEGNO)) {
        for (const segno of SEGNI) {
          const quale = `${dove} ${shell} ${posto} ${JSON.stringify(segno)}`;
          const tutto = dove === 'registro' && !shell && AVVISO_DA_SOLO.test(segno);
          assert.equal(copri(comando(segno, chiave)), tutto ? '[redacted]' : comando(segno, '[redacted]'), quale);
          assert.equal(copri(comando(segno, 'niente')), tutto ? '[redacted]' : comando(segno, 'niente'), `${quale}, senza segreti`);
        }
      }
    }
  }
  for (const copri of [oscuraFormeDiSegreto, oscuraFormeDiSegretoNellaProsa]) {
    for (const comando of Object.values(DOVE_STA_IL_SEGNO)) {
      for (const segno of SEGNI) assert.equal(copri(comando(segno, chiave)), comando(segno, '[redacted]'), JSON.stringify(segno));
    }
  }
});

/* Giro 1d, 27/12: in cmd i «^» che non cambiano il comando si tolgono prima di coprire, e le due letture non si allineavano più.
   `zq` sta subito prima del separatore: serve solo a ritrovarlo nell'uscita. */
const CON_IL_CARET = {
  'prima di una lettera': (s, v) => `echo a^b zq${s}${v} fine`,
  'dentro la chiave': (s, v) => `echo a zq${s}${v.replace('ghp', 'gh^p')} fi^ne`,
  'subito prima del separatore': (s, v) => `echo a^b zq^${s}${v} fine`,
  doppio: (s, v) => `echo a^^b c^d zq^^${s}${v} fine`,
  'a fine riga': (s, v) => `echo a^\nb^c zq${s}${v} fine`,
  'a fine riga, CRLF': (s, v) => `echo a^\r\nb^c zq${s}${v} fine`,
  'fra virgolette': (s, v) => `echo "a^b" c^d "e^f zq${s}${v} fi^ne" g^h`,
  'davanti alle virgolette': (s, v) => `echo ^"a^b zq${s}${v} fine^" c^d`,
};
const DOVE_STA_CMD = {
  'cmd diretto': [['cmd'], (c) => c],
  'cmd /c': [[undefined, 'bash', 'powershell'], (c) => `cmd /c "${c}"`],
  'cmd /c senza virgolette': [[undefined, 'bash', 'powershell'], (c) => `cmd.exe /c ${c}`],
  'dopo una parte di bash': [['bash', 'powershell'], (c) => `bash -c "echo l^m"; cmd /c ${c}`],
};
test('i comandi di cmd: col «^» la chiave dopo un a capo scritto è coperta come dopo uno spazio', () => {
  const chiave = FORME.github[0] + FORME.github[1];
  let confronti = 0;
  for (const [posto, [shells, avvolgi]] of Object.entries(DOVE_STA_CMD)) {
    for (const shell of shells) {
      for (const [dove, copri] of [['carta', carta(shell)], ['registro', registro(shell)]]) {
        for (const [caso, comando] of Object.entries(CON_IL_CARET)) {
          const oggi = copri(avvolgi(comando(' ', chiave)));
          const giaVisibile = siVede(oggi, A);
          for (const s of ['\\t', '\\n', ' \\t', ' \\n']) {
            const quale = `${posto}, ${dove} ${shell}, ${caso}, ${JSON.stringify(s)}`;
            const fuori = copri(avvolgi(comando(s, chiave)));
            /* fra le virgolette `gh^p_…` resta com'è: dopo uno spazio si vede già oggi, e qui non si cura */
            if (giaVisibile) { assert.equal(caso, 'dentro la chiave', `${quale}: ${oggi}`); continue; }
            assert.ok(!siVede(fuori, A), `${quale}: ${fuori}`);
            assert.equal(fuori, oggi.replace(/zq(\^*) /u, (_, caret) => `zq${caret}${s}`), quale);
            confronti += 1;
          }
        }
      }
    }
  }
  assert.ok(confronti > 400, String(confronti));
});

test('un comando già coperto da noi, avviso compreso, ripassa e resta uguale', () => {
  let conAvviso = 0;
  for (const shell of SHELL) {
    for (const s of [' ', '\\n']) {
      for (const comando of [`PASSWORD=${A} && eval "$PASSWORD" && echo "a${s}b"`, `echo "a${s}b" && export PASSWORD="ab$(id)cd"`, `echo "a${s}password=${A} b"`]) {
        const una = carta(shell)(comando);
        if (una.includes(ESECUZIONE)) conAvviso += 1;
        assert.equal(carta(shell)(una), una, `${shell}: ${comando}`);
      }
    }
  }
  assert.ok(conAvviso > 0);
});

test('Bearer e un a capo vero: si copre solo il valore e le righe restano quelle', () => {
  for (const copri of [oscuraFormeDiSegreto, oscuraFormeDiSegretoNellaProsa]) {
    for (const n of ['\n', '\r\n', ' \n\t', '\n\n']) {
      for (const schema of ['Bearer', 'Authorization: Bearer']) {
        assert.equal(copri(`uno${n}${schema}${n}${A}${n}due`), `uno${n}${schema}${n}[redacted]${n}due`, JSON.stringify([schema, n]));
      }
    }
    assert.equal(copri(`uno\nBearer \t${A}\ndue`), 'uno\n[redacted]\ndue');
  }
});

/* Lotto 1b, 27/12: la vista si fa sul testo di partenza. Rifatta sul testo già coperto, dopo un `[redacted]` prendeva altre parole. */
const quanti = (testo) => testo.split('[redacted]').length - 1;
const senzaACapoScritti = (testo) => testo.replaceAll('\\n', '~~');
test('un a capo scritto davanti non fa coprire altre parole', () => {
  const caso = '\'\'" npm set PASSWORD "); m';
  assert.equal(quanti(oscuraFormeDiSegreto(caso)), 1);
  for (const copri of [oscuraFormeDiSegreto, oscuraFormeDiSegretoNellaProsa, ...SHELL.flatMap((shell) => [carta(shell), registro(shell)])]) {
    assert.equal(quanti(copri(`a\\n${caso}`)), quanti(copri(caso)), copri(`a\\n${caso}`));
  }
});

test('un flusso di lavoro con un segreto e un printf: le righe dopo restano come senza l\'a capo scritto', () => {
  const testo = ['STORE_PASSWORD: ${{ secrets.X }}', "  printf '%s\\n' \"ok\"", '  npm config set "y', '  "dist": "npm set PASSWORD "', '  npm config set "y', '  npm config set "y'].join('\n');
  const righe = oscuraFormeDiSegreto(testo).split('\n');
  assert.equal(righe[0], 'STORE_PASSWORD: [redacted] secrets.X }}');
  assert.deepEqual(righe.slice(1, 4), testo.split('\n').slice(1, 4));
  assert.equal(righe[5], '  npm config set "y');
  assert.equal(senzaACapoScritti(righe.join('\n')), oscuraFormeDiSegreto(senzaACapoScritti(testo)));
});

test('un testo lungo già coperto alla prima passata torna identico', () => {
  const riga = (v) => `echo ${v} "uno\\ndue\\t" fine\\n\n`;
  const [davanti, corpo] = FORME.github;
  for (const copri of [oscuraFormeDiSegreto, oscuraFormeDiSegretoNellaProsa, carta('bash')]) {
    assert.equal(copri(riga(davanti + corpo).repeat(500)), riga('[redacted]').repeat(500));
  }
  const storto = '\'\'" npm set PASSWORD "); m\\n uno due\n'.repeat(301);
  assert.equal(senzaACapoScritti(oscuraFormeDiSegreto(storto)), oscuraFormeDiSegreto(senzaACapoScritti(storto)));
});

/* Niente tetto in millisecondi: su un PC carico è rosso da solo. Quattro volte il testo: tempo lineare = 4, al quadrato = 16. */
const cresceInLinea = (davanti, s, copri) => {
  const migliore = (caratteri) => {
    const testo = davanti + s.repeat(Math.ceil(caratteri / s.length));
    let ms = Infinity;
    for (let giro = 0; giro < 3; giro += 1) {
      const inizio = performance.now();
      copri(testo);
      ms = Math.min(ms, performance.now() - inizio);
    }
    return ms;
  };
  /* Rapporto sano misurato fino a 6,6, al quadrato 16: un disturbo solo non deve far cadere la prova, una crescita al quadrato cade sempre. */
  const tentativi = [];
  while (tentativi.length < 3) {
    /* Prima il lungo, poi il corto: è il lungo a scaldare il motore. */
    const lungo = migliore(400_000);
    const corto = migliore(100_000);
    /* Pavimento di 1 ms al tempo corto: sotto il millisecondo il rapporto è solo rumore. */
    const rapporto = lungo / Math.max(corto, 1);
    if (rapporto < 8) return;
    tentativi.push(`tentativo ${tentativi.length + 1}: 100.000 caratteri ${corto.toFixed(2)} ms, 400.000 ${lungo.toFixed(2)} ms, rapporto ${rapporto.toFixed(1)}`);
  }
  assert.fail(`${copri.name} ${JSON.stringify([davanti, s])}, ${tentativi.length} tentativi tutti >= 8: ${tentativi.join('; ')}`);
};

test('con un testo quattro volte più lungo il tempo non cresce al quadrato', () => {
  for (const davanti of ['', 'Bearer', 'basic', 'token', 'password']) {
    for (const s of [' ', '\\', '\\n', '\\\\t', 'token ', 'bearer\\n', 'basic A']) {
      for (const copri of [oscuraFormeDiSegreto, oscuraTestoInArrivo, formaDiSegretoNelTesto]) cresceInLinea(davanti, s, copri);
    }
  }
});

/* Giro 1e (giudice 27/12): una chiave privata con gli a capo scritti a una o più barre. Le righe sono finte e tutte diverse. */
const INIZIO = ['-----BEG', 'IN PRIVATE KEY-----'].join('');
const FINE = ['-----E', 'ND PRIVATE KEY-----'].join('');
const RIGHE = Array.from({ length: 6 }, (_, i) => Buffer.from(`Riga ${i};`.repeat(7)).toString('base64').slice(0, 64));
const righeVisibili = (testo) => RIGHE.filter((riga) => siVede(testo, riga)).length;
const TESTI = [oscuraFormeDiSegreto, oscuraFormeDiSegretoNellaProsa];
for (const barre of [1, 2, 3]) {
  for (const lettere of ['n', 'rn']) {
    const s = [...lettere].map((l) => '\\'.repeat(barre) + l).join('');
    for (const [quale, righe] of [['intera', [INIZIO, ...RIGHE, FINE]], ['senza END', [INIZIO, ...RIGHE]]]) {
      const pem = righe.join(s) + s;
      test(`chiave privata ${quale}, a capo ${s}: nel testo nessuna riga del corpo`, () => {
        for (const copri of TESTI) {
          for (const testo of [pem, `{"private_key":"${pem}"}`, `echo "${pem}"`, `printf '${pem}'`]) assert.equal(righeVisibili(copri(testo)), 0, copri(testo));
          assert.ok(copri(`echo "${pem}" && del x`).endsWith('&& del x'));
        }
      });
      test(`chiave privata ${quale}, a capo ${s}: nel comando nessuna riga, e il comando dopo si vede`, () => {
        for (const shell of SHELL) {
          for (const comando of [`echo "${pem}" && del x`, `printf '${pem}' && del x`]) {
            const fuori = carta(shell)(comando);
            assert.equal(righeVisibili(fuori), 0, `${shell} carta: ${fuori}`);
            assert.ok(fuori.includes('&& del x'), `${shell} carta: ${fuori}`);
            assert.equal(righeVisibili(registro(shell)(comando)), 0, `${shell} registro: ${registro(shell)(comando)}`);
          }
        }
      });
    }
  }
}

const ESC = String.fromCharCode(27);
const COLORI = [`${ESC}[32m`, `${ESC}[01;31m${ESC}[K`, '\\u001b[32m', '\\u001B[1;32m', '\\x1b[32m', '\\033[0m', '\\\\u001b[32m', '\\\\\\x1b[m'];
const IN_CIFRE = ['\\u000a', '\\u000A', '\\u000d', '\\u0009', '\\x0a', '\\x0D', '\\x09', '\\\\u000a', '\\\\\\x0a'];
for (const [quali, elenco] of [['un colore', COLORI], ['un a capo scritto in cifre', IN_CIFRE]]) {
  test(`dopo ${quali} una chiave si copre, nel testo e nel comando`, () => {
    const [davanti, corpo] = FORME.github;
    for (const s of elenco) {
      for (const pezzo of [`x${s}${davanti}${corpo}`, `Bearer${s}${A}`, `x${s}Bearer ${A}`]) {
        for (const copri of TESTI) assert.equal(siVede(copri(`${pezzo} fine`), A), false, copri(`${pezzo} fine`));
        for (const shell of SHELL) {
          const comando = `printf "${pezzo} fine" && altro-comando`;
          assert.equal(siVede(carta(shell)(comando), A), false, `${shell}: ${carta(shell)(comando)}`);
          assert.ok(carta(shell)(comando).endsWith('fine" && altro-comando'), `${shell}: ${carta(shell)(comando)}`);
          assert.equal(siVede(registro(shell)(comando), A), false, `${shell}: ${registro(shell)(comando)}`);
        }
      }
      assert.notEqual(formaDiSegretoNelTesto(`x${s}${davanti}${corpo} y`), null, JSON.stringify(s));
    }
  });
}

test('percorsi Windows, righe colorate senza segreti e sequenze a metà restano identici', () => {
  for (const testo of ['C:\\users\\u000', 'C:\\x0\\file', 'C:\\x09\\u000a\\file', `${ESC}[32mtutto bene${ESC}[0m`, '\\x1b[1;31merrore\\x1b[0m alla riga 3', `uno ${ESC} due`, `${ESC}[32`, '\\u001b[']) {
    for (const copri of [...TESTI, ...SHELL.flatMap((shell) => [carta(shell), registro(shell)])]) {
      assert.equal(copri(testo), testo);
      assert.equal(copri(`echo "${testo}"`), `echo "${testo}"`);
    }
  }
});

test('un colore finto non nasconde un programma sulla carta', () => {
  for (const shell of ['bash', 'powershell']) {
    for (const finto of ['\\x1b[0;calc.exe', '\\x1b[0;./calc.exe', `${ESC}[0;calc.exe`]) {
      assert.ok(carta(shell)(`x --password ${finto}`).includes('calc.exe'), carta(shell)(`x --password ${finto}`));
    }
  }
});

test('chiavi private e colori lunghissimi: il tempo non cresce al quadrato', () => {
  for (const [davanti, s] of [[INIZIO, '\\'], [INIZIO, 'QUJD\\\\n'], [INIZIO, '\\\\r'], ['', INIZIO], [`${ESC}[`, ';1'], ['', `${ESC}[1`], ['', '\\x1b[32m'], ['', '\\u000a']]) {
    for (const copri of [oscuraFormeDiSegreto, oscuraTestoInArrivo, formaDiSegretoNelTesto]) cresceInLinea(davanti, s, copri);
  }
});

const K = ['aB3dE5fG7hJ9', 'kL2mN4pQ6rS8tU1vW3xY'].join('');
test('i comandi: uscita esatta quando l\'a capo scritto sta fra il nome, il segno e il valore', () => {
  /* G06: due nomi di segreto separati da un a capo scritto: il secondo non fa da scudo al valore, in ogni shell. */
  for (const shell of SHELL) {
    for (const copri of [carta(shell), registro(shell)]) assert.equal(copri(`x --password\\n--token ${K}`), 'x --password\\n[redacted] [redacted]', `G06 ${shell}`);
  }
  /* G11: l'a capo scritto fra il nome e «=» non nasconde l'assegnazione, e l'avviso del valore eseguito resta. */
  assert.equal(carta('powershell')('$pass\\n=abc'), `$pass\\n=[redacted]${ESECUZIONE}`, 'G11 powershell');
  assert.equal(carta(undefined)('set\\npass=abc'), `set\\npass=[redacted]${ESECUZIONE}`, 'G11 senza shell');
  /* G12: il valore che comincia con un a capo scritto si copre per intero, anche il pezzo dopo lo spazio. */
  assert.equal(carta('powershell')('\\n$TOKEN=\\n h'), `\\n$TOKEN=[redacted]${ESECUZIONE} [redacted]${ESECUZIONE}`, 'G12');
  /* G13: un «^» dentro le virgolette di un altro comando non sposta il tratto coperto dopo. */
  assert.equal(carta('cmd')(`bash -c "x\\n^y" & --token\\n--token ${K}`), 'bash -c "x\\n^y" & --token\\n[redacted] [redacted]', 'G13 carta');
  assert.equal(registro('cmd')(`bash -c "x\\n^=" & --token \\nBearer ${K}`), 'bash -c "x\\n^=" & --token [redacted]', 'G13 registro');
  /* G14: con le virgolette spaiate il «^» davanti al valore non lo lascia vedere. */
  assert.equal(carta('cmd')(`sh -c ""&"\\nBearer ^${K.slice(12)}`), 'sh -c ""&"\\n[redacted]', 'G14');
  /* G30: un colore finto, senza cifra dopo il «;», non nasconde un programma che la shell può eseguire. */
  const finto = 'echo Bearer\\x1b[0;calc.exe-lungo-abbastanza-1234';
  for (const shell of SHELL) assert.equal(carta(shell)(finto), finto, `G30 ${shell}`);
});

/* Rilettura avversaria del 27/12, difetti A, B e C. Le tre letture senza shell dichiarata: registro, riga d'attività, domanda su disco. */
const attivita = (testo) => oscuraPerStruttura({ command: testo }).command;
const disco = (testo) => domandaPerIlDisco({ type: 'ApprovalRequested', azione: { comando: testo } }).azione.comando;
const SENZA_SHELL = { registro: registro(undefined), attivita, disco };
const INIZIO_CHIAVE = ['-----BEG', 'IN PRIVATE KEY-----'].join('');
const VALORE = 'Finta-segreta9';

test('A: un nome dopo l\'intestazione di una chiave privata non lascia scoperto il suo valore', () => {
  const letture = { testo: oscuraFormeDiSegreto, 'registro bash': registro('bash'), ...SENZA_SHELL };
  for (const shell of SHELL) letture[`carta ${shell}`] = carta(shell);
  for (const nome of ['PASSWORD=', 'SECRETS=', 'apiKey=', 'Password: ']) {
    for (const s of ['\\n', '\\\\n', '\\\\\\\\n']) {
      for (const [dove, copri] of Object.entries(letture)) {
        const fuori = copri(`${INIZIO_CHIAVE}\n${nome}${s}${VALORE}`);
        assert.equal(siVede(fuori, VALORE), false, `${dove} ${nome}${s}: ${fuori}`);
      }
    }
  }
  /* con una tabulazione scritta, nel testo largo: sulla carta la fine di questo valore si vedeva già prima */
  const largo = oscuraFormeDiSegreto(`${INIZIO_CHIAVE}\nPASSWORD=\\\\nZmludGE=\\t=Vw$Wsegreto`);
  assert.equal(siVede(largo, 'Vw$Wsegreto'), false, largo);
});

test('A: le righe di una chiave tagliata restano coperte, anche se l\'ultima finisce con un nome', () => {
  const riga = ['QUJDREVGR0hJSktM', 'TU5PUFFSU1RVVldY'].join('');
  for (const ultima of ['QmFzZTY0Zmlu=', 'QUJDREVGR0hZk9MYTOKEN=', 'QUJDREVGR0hZk9PASSWORD=', 'QUJDREVGR0h/PASSWORD=', 'QUJDREVGR0hKey9=']) {
    for (const coda of ['', '\nil resto']) {
      for (const [dove, copri] of Object.entries({ testo: oscuraFormeDiSegreto, carta: carta('bash'), ...SENZA_SHELL })) {
        const fuori = copri(`${INIZIO_CHIAVE}\n${riga}\n${ultima}${coda}`);
        assert.equal(siVede(fuori, riga) || siVede(fuori, ultima), false, `${dove} ${ultima}: ${fuori}`);
        /* il testo largo può coprire anche la prima parola della riga dopo: copertura in più, accettata */
        const intera = dove === 'carta' || dove === 'registro';
        assert.ok(fuori.endsWith(intera ? coda : coda.replace('\nil', '')), `${dove} ${ultima}: ${fuori}`);
      }
    }
  }
});

test('A: un blocco chiave non si prende la riga dopo con il nome, e il valore di quel nome resta coperto', () => {
  /* perché: leggendo gli a capo a più barre AL POSTO della lettura di prima, il blocco copriva «Authorization» o «PGPASSWORD» e il valore restava visibile */
  const b = (quante) => '\\'.repeat(quante), CHIAVE_RSA = INIZIO_CHIAVE.replace('PRIVATE', 'RSA PRIVATE');
  const dentroJson = (corpo) => `{"a":"{\\"t\\":\\"${corpo}\\"}"}`;
  const basic = ['ADQyPIAm8SODht', '8HwPobav5bc0Xu$DQSq'].join(''), dopoIlNome = ['hunter', 'CmVS'].join('');
  const casi = [
    ['Basic, JSON dentro JSON', oscuraFormeDiSegreto, dentroJson(`${INIZIO_CHIAVE}${b(2)}nAuthorization: Basic ${CHIAVE_RSA}${b(8)}n${basic} x`), ['ADQyP', 'bc0Xu', 'DQSq']],
    ['PGPASSWORD, JSON dentro JSON', oscuraFormeDiSegreto, dentroJson(`${CHIAVE_RSA}${b(4)}nAuthorization: Bearer PGPASSWORD=${b(8)}n${INIZIO_CHIAVE}${b(2)}n${dopoIlNome} finto`), [dopoIlNome]],
    ['Basic e il gettone alla riga dopo', attivita, `k = "${CHIAVE_RSA}${b(1)}n${b(2)}r${b(2)}n\nAuthorization: Basic \n${['npm', '_osXiaF'].join('')}${b(1)}u001b[32m${['qZ5S64wa0Zlxk0W', 'c8eLCYPQTm5rKfB'].join('')}`, ['npm_os', 'qZ5S6']],
  ];
  const visibili = [];
  for (const [nome, copri, testo, vietati] of casi) {
    const fuori = copri(testo);
    for (const pezzo of vietati) if (fuori.includes(pezzo)) visibili.push(`${nome}: ${pezzo}`);
  }
  assert.deepEqual(visibili, []);
});

test('A: le credenziali si leggono anche sul testo di partenza', () => {
  /* perché: il gettone o il blocco chiave si prende «Authorization» e la passata dopo non lo trova più (guasto G39 sfuggito prima di questa prova) */
  const gettone = ['npm', '_', 'aB3dE5fG7hJ9kL1mN3', 'pQ5rS7tU9vW1xY3zA5'].join('');
  const casi = [
    `${gettone}Authorization: Basic ${['Zq71Vb65', 'zX21tDO'].join('')}`,
    `${INIZIO_CHIAVE}\nAuthorization: Basic \n${['Zq71Vb65', 'zX21tDO'].join('!')}`,
  ];
  const visibili = [];
  for (const [dove, copri] of Object.entries({ testo: oscuraFormeDiSegreto, struttura: (t) => oscuraPerStruttura({ testo: t }).testo })) {
    for (const testo of casi) {
      const fuori = copri(testo);
      for (const pezzo of ['Zq71V', 'zX21t']) if (fuori.includes(pezzo)) visibili.push(`${dove}: ${fuori}`);
    }
  }
  assert.deepEqual(visibili, []);
});

test('B: il comando dopo un valore già coperto resta leggibile nella riga d\'attività', () => {
  assert.equal(attivita(`X_TOKEN=${'A'.repeat(24)}&echo ok`), 'X_TOKEN=[redacted]&echo ok');
  const conUguali = attivita('X_TOKEN=AAAABBBBCCCCDDDD12==&echo ok');
  assert.ok(conUguali.endsWith('&echo ok') && !siVede(conUguali, 'AAAABBBBCCCCDDDD12'), conUguali);
});

test('C: un segreto accanto a un «^» che si copriva per intero resta coperto, e col testo allineato il resto si legge', () => {
  const finto = ['Zq7vx49JZj', 'kWYKYx9'];
  for (const testo of [`-password= ${finto.join('^')}\\t`, `'TOKEN='^${finto.join('')}'"^\n`]) {
    for (const [dove, copri] of Object.entries(SENZA_SHELL)) {
      const fuori = copri(testo);
      assert.equal(siVede(fuori.replaceAll('^', ''), finto.join('')), false, `${dove} ${JSON.stringify(testo)}: ${fuori}`);
    }
  }
  /* senza una forma nota, dopo un'opzione che di solito porta una password */
  const visibili = [];
  for (const [testo, valore] of [['\\\\n^-p ^^vzkzkq', 'vzkzkq'], ['-u me:^yxykjqz^ ', 'yxykjqz'], ['mysql -u me -p^vxvkyjqzq^\\n', 'vxvkyjqzq'],
    ['curl --user me:^yxykjqz^ "', 'yxykjqz'], ['--token ^vzkzkq^ \\n', 'vzkzkq'],
    [' hunteriTUP finto Rthazc^url', 'hunteriTUP'], [' hunteriTUP finto Rthazc^url', 'Rthazcurl']]) {
    for (const [dove, copri] of Object.entries(SENZA_SHELL)) {
      const fuori = copri(testo);
      if (siVede(fuori.replaceAll('^', ''), valore)) visibili.push(`${dove}: ${fuori}`);
    }
  }
  assert.deepEqual(visibili, []);
  for (const [dove, copri] of Object.entries(SENZA_SHELL)) assert.equal(copri(`rg "x\\n^y" src; TOKEN=${A}`), 'rg "x\\n^y" src; TOKEN=[redacted]', dove);
});

test('B: la riga d\'attività copre la chiave e anche il valore dopo il nome attaccato alla chiave', () => {
  const finta = 'Fint0'.repeat(4), chiave = ['sk', '-ant-api03-', finta].join('');
  for (const testo of [`printf "x\\n${chiave}-password= Zq7Finta9"`, `printf "x\\nBearer ${'Finta0'.repeat(4)}/password= Zq7Finta9"`, `\\x1b[31m${chiave}password= Zq7Finta9`]) {
    const fuori = attivita(testo);
    assert.equal(siVede(fuori, 'Zq7Finta9') || siVede(fuori, finta) || fuori.includes('Finta0'), false, fuori);
  }
  /* il tratto largo comincia dentro uno già coperto: il valore dopo il nome non deve restare fuori */
  const misto = attivita(`-u me:"^Zq7Q62kwYXQ9ywkQ9';  && rg -U '\\x0aTOKEN=vvyjwqj''password: "qzzxwwzwyjz^'`);
  assert.equal(siVede(misto, 'qzzxwwzwyjz'), false, misto);
  assert.equal(attivita('printf "x\\nciao" && ls'), 'printf "x\\nciao" && ls');
});

test('C: senza una shell dichiarata, un a capo e un «^» non cancellano un comando senza segreti', () => {
  for (const testo of ['rg -U "import x\\n^export" src', 'grep -nP "\\t^x" a.txt', 'sed -i "s/\\n^a/b/" f; echo fatto', 'node -e "console.log(\'a\\n\' + 2^3)"',
    'type "C:\\nuovi\\temp\\a^b.txt"', 'Get-Content a.txt | Select-String "\\t^riga"', 'git show main^\necho fatto']) {
    for (const [dove, copri] of Object.entries(SENZA_SHELL)) assert.equal(copri(testo), testo, dove);
  }
  /* limite noto, come in 9269c6a6a: con un «^» che cmd toglie, senza una shell dichiarata si copre tutto */
  for (const testo of ["rg -n '\\n^foo' src", 'git log --format="%h\\n%s" main^2', 'rg "a\n^b" src']) {
    for (const [dove, copri] of Object.entries(SENZA_SHELL)) assert.equal(copri(testo), '[redacted]', `${dove} ${testo}`);
  }
});

test('C: nessun segreto si scopre prima, dopo o attaccato a un «^», e il resto del comando si legge', () => {
  const github = FORME.github[0] + A;
  for (const s of ['\\n', '\\t', '\\\\n', '\n']) {
    for (const c of ['^', '^^', '^\n']) {
      for (const [davanti, corpo] of [['', github], ['password=', A], ['--password ', A], ['Bearer ', A]]) {
        const segreto = davanti + corpo;
        for (const testo of [`echo "x${s}${segreto} y${c}z" && fine-comando`, `echo "x${s}y${c}z ${segreto} w" && fine-comando`, `echo "x${s}y" ${c} ${segreto} && fine-comando`,
          `echo "x${s}${segreto}${c}" && fine-comando`, `echo "x${s}${c}${segreto} w" && fine-comando`, `echo x${s}${segreto} ${c} && fine-comando`,
          `echo x${s}y ${davanti}${c}${corpo} && fine-comando`, `echo x${s}y ${segreto}${c}`, `rg "a${s}^b" ${segreto} && fine-comando`]) {
          for (const [dove, copri] of Object.entries(SENZA_SHELL)) {
            /* una forma intera mai; un valore dopo un nome si vede solo se si vede anche con uno spazio al posto dell'a capo (`Bearer ^^valore`) */
            const fuori = copri(testo), vede = (t) => siVede(t.replaceAll('^', ''), corpo);
            assert.equal(vede(fuori) && (davanti === '' || !vede(copri(testo.replace(s, () => ' ')))), false, `${dove} ${JSON.stringify(testo)}: ${JSON.stringify(fuori)}`);
          }
        }
      }
    }
  }
  /* spezzato da un «^» fuori dalle doppie: cmd lo toglie e il segreto è intero; si copre anche il «^» */
  for (const testo of [`echo "x\\n^y" & echo ${github.slice(0, 12)}^${github.slice(12)} & dir`, `echo "x\\n^y" & app --password ${A.slice(0, 9)}^${A.slice(9)} & dir`]) {
    for (const [dove, copri] of Object.entries(SENZA_SHELL)) {
      const fuori = copri(testo);
      assert.equal(siVede(fuori, github) || siVede(fuori, A.slice(9)), false, `${dove}: ${fuori}`);
      assert.ok(fuori.startsWith('echo "x\\n^y" & ') && fuori.endsWith('[redacted] & dir'), `${dove}: ${fuori}`);
    }
  }
  for (const [dove, copri] of Object.entries(SENZA_SHELL)) assert.equal(copri(`rg "a\\n^b" src --password ${A} && ls`), 'rg "a\\n^b" src --password [redacted] && ls', dove);
});

test('Basic e token: le soglie esatte fra un valore da coprire e una parola qualsiasi', () => {
  /* G16: dopo Basic, lettere e cifre insieme si coprono anche se non sono utente e password in base64. */
  assert.equal(oscuraFormeDiSegreto('Basic abcdefghij0123456789 y'), 'Basic [redacted] y', 'G16');
  /* G18: sole lettere minuscole, per quanto lunghe, sono una parola e restano. */
  for (const testo of ['token abcdefghijklmnopqrstuvwxyz y', 'Basic abcdefghijklmnopqrstuvwx y']) assert.equal(oscuraFormeDiSegreto(testo), testo, 'G18');
  /* G19: dopo token si copre da 20 caratteri in su; con 19 il testo resta. */
  assert.equal(oscuraFormeDiSegreto('token abcdefghij0123456789 y'), 'token [redacted] y', 'G19 venti');
  assert.equal(oscuraFormeDiSegreto('token abcdefghi0123456789 y'), 'token abcdefghi0123456789 y', 'G19 diciannove');
  /* G25: un base64 che contiene un carattere di controllo non è utente e password: resta. */
  assert.equal(oscuraFormeDiSegreto('Basic YWI6YwI= y'), 'Basic YWI6YwI= y', 'G25');
});

/* Una passata copre un gettone e si prende il nome attaccato; la passata dopo non trova più il nome, e il valore tornava visibile. */
const LARGA = (t) => oscuraFormeDiSegreto(t), STRUTTURA = (t) => oscuraPerStruttura({ command: t }).command;
const PEM = '-----BEGIN RSA PRIVATE' + ' KEY-----';
for (const [nome, copri, testo, vietati] of [
  ['nome mangiato da un gettone (attività)', STRUTTURA, "dXRlbnRlOkJndDR0NHlGcg==\\npassword=\"-p \"api_key\": \r\n\"&&=hunter\rexqG finto behVp'kpzjHLIaLpa4tjLcG6zpzR5 fine", ['hunter']],
  ['segno tagliato a metà (attività)', STRUTTURA, 'Zq71Vb65zX21tDO$(\\\\n"api_key": \n    \\\\r\\\\ngh' + 'p_caVvCHxmJUS90oaKl5BTyYUZcJ43yFxbmGhOkgoFwmJN\u001b[KTRLIvNomi7Fq5v5ciao${Y}', ['TRLIvNomi7Fq5v5']],
  ['password mangiata da bearer (testo largo)', LARGA, `bearer\ne3VcTPS162nUTaH4JRnKi05password='${PEM}` + "\\né\\\nFnBNO$xVIZY^Tp2Jnp" + "m_hmb9KSmbgKeWDIlsb4SvJlssfBspJrEbqfE9'EGdl6$HncP7^0ZsK'", ['FnBNO', 'npm_hmb9']],
  ['intestazione mangiata da un blocco chiave (JSON)', LARGA, `{"t":"${PEM}` + '\\\\nAuthorization: Basic ^\\r\\n^\\r\\n{5IHW2$glkLN^nGIY"}', ['5IHW2', 'glkLN']],
  ['cmd /c toglie i ^ (attività)', STRUTTURA, '  ciao\\nEAWuq$Z5vbo^T7RLSS776j21tVyxkzRFyPbNEp5= cmd /c "\\u000acurl -u utente:twine upload -p AakVG$nwomo^CSB4', ['nwomo', 'CSB4']],
]) {
  test(`mai meno di prima: ${nome}`, () => {
    const fuori = copri(testo);
    for (const vietato of vietati) assert.equal(fuori.includes(vietato), false, `${vietato}: ${JSON.stringify(fuori)}`);
  });
}

test('mai meno di prima: il comando dopo un valore fra virgolette si legge ancora', () => {
  const fuori = STRUTTURA('X_TOKEN="a"&echo ok');
  assert.ok(fuori.includes('&echo ok'), fuori);
});

/* Una chiave con gli a capo scritti e un «^» che cmd toglie. L'attesa è scritta a mano: tutto coperto, tranne il «^» dentro una chiave a una
   barra sola, che anche prima si copriva a tratti (lì, senza la riga END, la seconda riga si vedeva già: qui non si chiede). */
const RIGHE_FINTE = [['Zq7vx49JZ', 'jkWYKYx9Pm3Lr8T'], ['Hb5Nc2Wd6Xf1', 'Vg4Qs7Rt0Jy3']];
const [RIGA_UNO, RIGA_DUE] = RIGHE_FINTE.map((r) => r.join(''));
const chiaveFinta = ({ etichetta = '', barre, dove, conFine, vero }) => {
  const trattini = '-'.repeat(5), segno = (parola) => `${trattini}${parola} ${etichetta}PRIVATE` + ` KEY${trattini}`;
  const scritto = '\\'.repeat(barre) + 'n', altro = vero ? '\n' : scritto;
  const uno = dove === 'dentro' ? RIGHE_FINTE[0].join('^') : RIGA_UNO;
  return `echo ${dove === 'prima' ? '^x ' : ''}${segno('BEGIN')}${scritto}${uno}${altro}${RIGA_DUE}${conFine ? altro + segno('END') : ''}${dove === 'dopo' ? ' ^y' : ''} && dir`;
};
for (const barre of [1, 2, 3, 4]) {
  test(`chiave privata con un «^» e a capo scritti, barre ${barre}: senza shell si copre come prima`, () => {
    const visibili = [];
    for (const etichetta of ['', 'RSA ', 'EC ', 'OPENSSH ', 'ENCRYPTED ']) for (const dove of ['prima', 'dentro', 'dopo']) {
      for (const conFine of [true, false]) for (const vero of [true, false]) for (const [chi, copri] of Object.entries(SENZA_SHELL)) {
        const fuori = copri(chiaveFinta({ etichetta, barre, dove, conFine, vero })), senza = fuori.replaceAll('^', '');
        const bene = barre === 1 && dove === 'dentro' ? !siVede(senza, RIGA_UNO) && !(conFine && siVede(senza, RIGA_DUE)) : fuori === '[redacted]';
        if (!bene) visibili.push(`${chi}, ${etichetta}«^» ${dove}, END ${conFine}, a capo vero ${vero}: ${JSON.stringify(fuori)}`);
      }
    }
    assert.equal(visibili.length, 0, `${visibili.length} casi, il primo: ${visibili[0]}`);
  });
}

test('chiave privata con un «^» e più barre: con la shell dichiarata il resto del comando si legge', () => {
  const testo = chiaveFinta({ barre: 2, dove: 'dentro', conFine: true, vero: false });
  for (const shell of ['cmd', 'bash']) {
    const fuori = registro(shell)(testo);
    assert.ok(fuori.startsWith('echo [redacted]') && fuori.endsWith(' && dir'), `${shell}: ${fuori}`);
    /* solo cmd toglie il «^»: in bash è un carattere vero, e quella riga non è una riga di chiave */
    if (shell === 'cmd') assert.equal(siVede(fuori, RIGA_UNO) || siVede(fuori, RIGA_DUE), false, fuori);
  }
});

/* «token …» e «Basic …» non si prendono lo schema di un indirizzo attaccato: la sua password si copre per prima. */
test('un indirizzo con la password attaccato a «token …» o «Basic …»: la password si copre', () => {
  const v = ['mN4pQ6', 'rS8kZ'].join(''), visibili = [];
  const attaccati = ['hunter2hunter2git+https', 'uhunter2hunter2https', 'ab12cd34ef56gh78redis', 'a1b2-c3d4-e5f6-a7b8postgres'];
  const davanti = [...['TOKEN ', 'token '].flatMap((nome) => attaccati.map((a) => nome + a)), 'Basic a1B2c3D4e5F6g7H8i9J0+https'];
  const uscite = { testo: oscuraFormeDiSegreto, prosa: oscuraFormeDiSegretoNellaProsa, 'in arrivo': oscuraTestoInArrivo };
  for (const [quale, copri] of Object.entries(uscite)) {
    for (const inizio of davanti) {
      const fuori = copri(`${inizio}://me:${v}@h.it`);
      if (fuori.includes(v)) visibili.push(`${quale}: ${fuori}`);
    }
    assert.equal(copri('token corto1 https://h.it/a'), 'token corto1 https://h.it/a', quale);
  }
  assert.equal(visibili.length, 0, `${visibili.length} casi, il primo: ${visibili[0]}`);
});
