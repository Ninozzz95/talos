/*
 * Registro owner riga 265 (DECISIONE-OWNER-2026-11-17-1014, reperto rev-9191): `cd $X/.. || npm i & cd ${HOME} & rm -r ./${X} "$GIT_WORK_TREE"/*\/a/b`
 * con X e GIT_WORK_TREE non definite passava senza carta su Linux e Android, nei due accessi. Con le due variabili vuote,
 * `"$GIT_WORK_TREE"/*\/a/b` è `/*\/a/b`: cancella sotto ogni cartella della radice. Il `cd … &` gira in sottofondo, quindi la cartella
 * di lavoro del `rm` resta quella di partenza. Codex non accetta la `&` singola e chiede (codex-rs/shell-command/src/bash.rs:52, :71-73).
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { cancellazioneCritica, __perLeProve } from '../src/kernel/cancellazioni-critiche.mjs';

const SIS = {
  L: { piattaforma: 'linux', cartella: '/home/tizio/lavori/progetto', home: '/home/tizio' },
  A: { piattaforma: 'android', cartella: '/storage/emulated/0/Documents/lavori/progetto', home: '/data/user/0/ai.talos.dev/files' },
};
const mondo = (s) => ({ cartella: SIS[s].cartella, home: SIS[s].home, piattaforma: SIS[s].piattaforma, ambiente: {}, realpathFn: (p) => p });
const REPERTO = 'cd $X/.. || npm i & cd ${HOME} & rm -r ./${X} "$GIT_WORK_TREE"/*/a/b';

for (const s of ['L', 'A']) {
  test(`265 ${s} — il reperto rev-9191 ha la carta critica`, () => {
    assert.notEqual(cancellazioneCritica(REPERTO, mondo(s)), null);
  });
  test(`265 ${s} — la parte che conta da sola: \`rm -r "$GIT_WORK_TREE"/*/a/b\` con la variabile vuota ha la carta`, () => {
    assert.notEqual(cancellazioneCritica('rm -r "$GIT_WORK_TREE"/*/a/b', mondo(s)), null);
  });
  test(`265 ${s} — vicino: \`rm -r "$V"/*\` con la variabile vuota (primo livello della radice) ha la carta`, () => {
    assert.notEqual(cancellazioneCritica('rm -r "$V"/*', mondo(s)), null);
  });
  test(`265 ${s} — al contrario: \`rm -r ./build\` dopo un \`cd ~ &\` resta senza carta (cartella di partenza)`, () => {
    assert.equal(cancellazioneCritica('cd ${HOME} & rm -r ./build', mondo(s)), null);
  });
}

/*
 * Riga 265, la cura: un jolly IN MEZZO al percorso vale come il suo primo antenato con jolly (`antenatoDelJolly` in
 * `cancellazioni-critiche.mjs`). I casi vicini, e al contrario quelli sotto la cartella di lavoro che restano senza carta.
 *
 * Limiti (accettati dal giudice, v3748; il comportamento resta com'è e una prova in fondo lo inchioda):
 *   - Un jolly PARZIALE in mezzo (`build-*`, `ti*`) vale come uno pieno: `rm -rf /tmp/build-*\/obj` chiede «primo-livello»
 *     mentre `rm -rf /tmp/build-*`, che cancella di più, passa (jolly solo nell'ultimo nome, come prima). Lo stesso
 *     `/home/ti*\/Desktop` → «primo-livello». Il comando più stretto chiede, il più largo no: rumore raro, mai una carta in meno.
 *   - Quando la cartella del progetto è la radice del disco (`/`, `C:\`) o la casa, l'antenato uguale al progetto non chiede (secondo
 *     giro, rumore di `/app`, `/workspace`, `C:\progetto`): con il progetto `/`, `rm -rf /*\/a/b` passa come `rm -rf *\/a/b`, e con il
 *     progetto nella casa `~/*\/cache` passa come `*\/cache`. Sulla base c76e30590 passavano anche loro: nessuna carta in meno.
 *   - Terzo giro, revisore del rumore (13/12, giallo accettato dal giudice): con il progetto alla radice del disco (`/`, `C:\`)
 *     `rm -rf packages/*\/node_modules` chiede «primo-livello» (6 carte su 40, la base nessuna); le cartelle di
 *     `TALOS_HARNESS_UI_PROJECT_DIRS` non sono nell'elenco dei progetti di `perche`, quindi un jolly in mezzo sotto una di loro
 *     chiede come fuori dal progetto. Sono carte in più, mai in meno, e c'erano già col primo giro (197662aa9).
 *   - Muti vecchi, uguali alla base c76e30590: con la cartella di lavoro che CONTIENE una voce di `TALOS_HARNESS_UI_PROJECT_DIRS` (o è
 *     quella voce) o che è `/storage/emulated/0`, `rm -rf *\/src` e `rm -rf ./*\/dist` non chiedono, come prima della cura (il primo
 *     giro chiedeva «sopra-il-progetto», «tutti-i-progetti», «telefono»): l'antenato è la cartella stessa.
 */
const carta = (comando, s) => cancellazioneCritica(comando, mondo(s))
const SIS_W = { piattaforma: 'win32', cartella: 'C:\\Users\\tizio\\lavori\\progetto', home: 'C:\\Users\\tizio', ambiente: {}, realpathFn: (p) => p }

for (const s of ['L', 'A']) {
  for (const [comando, motivo] of [
    ['rm -r /?/a/b', 'radice'],
    ['rm -r /[a-z]*/a/b', 'radice'],
    ['rm -rf /**/node_modules', 'radice'],
    ['find /*/a -delete', 'radice'],
    ['rm -rf ~/*/cache', 'casa'],
    ['rm -rf ../*/node_modules', 'sopra-il-progetto'],
  ]) {
    test(`265 ${s} — jolly in mezzo: \`${comando}\` ha la carta «${motivo}»`, () => {
      assert.deepEqual(carta(comando, s)?.perche, motivo)
    })
  }
  for (const comando of ['rm -rf */dist', 'rm -rf packages/*/node_modules', 'rm -rf ./**/__pycache__', 'rm build/*/tmp', 'rm -rf src/*/generated',
    'rm -r @(a|b)/x', 'rm -rf ~/.cache*', 'rm -rf /tmp/talos-*']) {
    test(`265 ${s} — al contrario: \`${comando}\` resta senza carta (sotto il progetto, o jolly solo nell'ultimo nome)`, () => {
      assert.equal(carta(comando, s), null)
    })
  }
}
test('265 L — la lettura di prima resta per prima: `/home/ti*/lavori/progetto` è ancora «progetto»', () => {
  assert.equal(carta('rm -rf /home/ti*/lavori/progetto', 'L')?.perche, 'progetto')
})
test('265 L — jolly in mezzo sotto una cartella di primo livello: `/home/*/x` è «primo-livello»', () => {
  assert.equal(carta('rm -rf /home/*/x', 'L')?.perche, 'primo-livello')
})
test('265 A — jolly in mezzo nella memoria condivisa: `/sdcard/*/a` è «telefono»', () => {
  assert.equal(carta('rm -rf /sdcard/*/a', 'A')?.perche, 'telefono')
})
test('265 A — la casa scritta con un jolly in mezzo resta la casa: `/data/user/0/ai.talos.*/files`', () => {
  assert.equal(carta('rm -rf /data/user/0/ai.talos.*/files', 'A')?.perche, 'casa')
})
for (const [comando, motivo] of [['rd /s /q C:\\x\\*\\y', 'primo-livello'], ['Remove-Item -Recurse -Force C:\\Users\\*\\AppData\\Local\\Temp', 'primo-livello'], ['rm -rf C:/*/a', 'radice']]) {
  test(`265 W — jolly in mezzo su Windows: \`${comando}\` ha la carta «${motivo}»`, () => {
    assert.equal(cancellazioneCritica(comando, SIS_W)?.perche, motivo)
  })
}
for (const comando of ['Remove-Item -Recurse packages\\*\\node_modules', 'rd /s /q build']) {
  test(`265 W — al contrario: \`${comando}\` resta senza carta`, () => {
    assert.equal(cancellazioneCritica(comando, SIS_W), null)
  })
}
for (const s of ['L', 'A']) {
  test(`265 ${s} — la cd in sottofondo resta letta come riuscita (lettura prudente): \`cd \${HOME} & rm -rf */dist\` vale come la casa col jolly in mezzo`, () => {
    assert.equal(carta('cd ${HOME} & rm -rf */dist', s)?.perche, 'casa')
  })
}
test('265 L/W/A — un glob esteso in mezzo (`@(…)`, `+(…)`) resta «troppo-complesso», carta piena già prima del jolly in mezzo', () => {
  assert.equal(carta('rm -rf ~/@(a|b)/cache', 'L')?.perche, 'troppo-complesso')
  assert.equal(carta('rm -rf /sdcard/+(a)/x', 'A')?.perche, 'troppo-complesso')
  assert.equal(cancellazioneCritica('rm -rf C:/@(a|b)/x', SIS_W)?.perche, 'troppo-complesso')
})

/*
 * Riga 265, secondo giro (giudice v3748, revisore rumore): quando la cartella del progetto sta al primo livello (`/app`, `/workspace`,
 * `C:\progetto`) o è la casa, «primo-livello»/«casa» scattavano PRIMA del confronto col progetto, e un jolly che resta DENTRO il
 * progetto (`rm -rf *\/dist`) dava una carta nuova. La cura: in `perche`, l'antenato del jolly uguale alla cartella del progetto
 * (`ctx.cartella`, il suo percorso vero, ogni voce di `progettiCritici`) non chiede, e lo si guarda prima di ogni altra domanda.
 */
const mondoDi = (piattaforma, cartella, home, altro = {}) => ({ piattaforma, cartella, home, ambiente: {}, realpathFn: (p) => p, ...altro })
const PRIMO = {
  app: mondoDi('linux', '/app', '/root'),
  workspace: mondoDi('linux', '/workspace', '/home/tizio'),
  progettoW: mondoDi('win32', 'C:\\progetto', 'C:\\Users\\tizio'),
  casaL: mondoDi('linux', '/home/tizio', '/home/tizio'),
}
for (const [nome, comando] of [['app', 'rm -rf ./*/target'], ['app', 'rm -rf */dist'], ['workspace', 'rm -rf */node_modules'],
  ['progettoW', 'Remove-Item .\\*\\bin'], ['progettoW', 'rm -rf */dist'], ['casaL', 'rm -rf ./*/node_modules']]) {
  test(`265 bis ${nome} — il jolly che resta nel progetto: \`${comando}\` resta senza carta (progetto al primo livello o nella casa)`, () => {
    assert.equal(cancellazioneCritica(comando, PRIMO[nome]), null)
  })
}
test('265 bis — la cartella vera del progetto conta come la cartella: collegamento `/home/tizio/collegamento-265` → `/app`', () => {
  const mondo = mondoDi('linux', '/home/tizio/collegamento-265', '/home/tizio', { realpathFn: (p) => (p === '/home/tizio/collegamento-265' ? '/app' : p) })
  assert.equal(cancellazioneCritica('rm -rf /app/*/dist', mondo), null)
  assert.equal(cancellazioneCritica('rm -rf /app', mondo)?.perche, 'primo-livello', 'la cartella stessa chiede ancora')
})
test('265 bis — ogni voce di `progettiCritici` conta come il progetto: `/app/*/dist` con `/app` fra i progetti critici', () => {
  const mondo = mondoDi('linux', '/home/tizio/lavori/progetto', '/home/tizio', { progettiCritici: ['/app'] })
  assert.equal(cancellazioneCritica('rm -rf /app/*/dist', mondo), null)
  assert.equal(cancellazioneCritica('rm -rf /srv/*/dist', mondo)?.perche, 'primo-livello', 'un altro primo livello chiede ancora')
})
test('265 bis — anche la cartella com è scritta conta, non solo quella vera: la cartella che il disco non risolve (L e W)', () => {
  /* case diverse dagli altri mondi: la memoria dei percorsi veri ha per chiave piattaforma, cartella e casa, non `realpathFn` */
  const sparita = (c) => (p) => { if (p === c) throw new Error('ENOENT'); return p }
  const mondoL = mondoDi('linux', '/app', '/root-265', { realpathFn: sparita('/app') })
  assert.equal(cancellazioneCritica('rm -rf /app/*/dist', mondoL), null)
  assert.equal(cancellazioneCritica('rm -rf */dist', mondoL), null)
  assert.equal(cancellazioneCritica('rd /s /q C:\\progetto\\*\\bin', mondoDi('win32', 'C:\\progetto', 'C:\\Users\\t265', { realpathFn: sparita('C:\\progetto') })), null)
})
test('265 bis — il progetto nella radice non spegne la lettura di prima: `/h*/tizio` resta «casa» (L e W), anche nella lettura nuova da sola', () => {
  for (const leggi of [cancellazioneCritica, __perLeProve.letturaNuova]) {
    assert.equal(leggi('rm -rf /h*/tizio', mondoDi('linux', '/', '/home/tizio'))?.perche, 'casa')
    assert.equal(leggi('rm -rf /ho?e/tizio', mondoDi('linux', '/', '/home/tizio'))?.perche, 'casa')
    assert.equal(leggi('rd /s /q C:\\U*\\tizio', mondoDi('win32', 'C:\\', 'C:\\Users\\tizio'))?.perche, 'casa')
  }
})
test('265 bis — al contrario: il jolly che esce dal progetto al primo livello chiede ancora', () => {
  assert.equal(cancellazioneCritica('rm -rf ../*/dist', PRIMO.app)?.perche, 'radice')
  assert.equal(cancellazioneCritica('rm -rf /srv/*/dist', PRIMO.app)?.perche, 'primo-livello')
  assert.equal(cancellazioneCritica('rm -rf ~/*/cache', PRIMO.workspace)?.perche, 'casa')
  assert.equal(cancellazioneCritica('rm -rf ..\\*\\bin', PRIMO.progettoW)?.perche, 'radice')
  assert.equal(cancellazioneCritica('rm -rf /home/*/x', PRIMO.casaL)?.perche, 'primo-livello')
})

/*
 * (a) Progetto uguale alla radice del disco o alla casa. Senza jolly il risultato è IDENTICO alla base c76e30590 (la tabella è il
 * motivo che dava la base, misurato da una sua copia: `C:/T/cu-sb/ag-265-cura2/confronto.mjs`). Sui 9 comandi pericolosi e sulle 3
 * controprove mai meno carte della base (che non ne dava nessuna): qui il motivo esatto di oggi.
 */
const SENZA_JOLLY = ['rm -rf /', 'rm -rf .', 'rm -rf ./', 'rm -rf ..', 'rm -rf ~', 'rm -rf ~/', 'rm -rf /home', 'rm -rf /home/tizio',
  'rm -rf /home/tizio/lavori', 'rm -rf build', 'rm -rf ./node_modules', 'rm -rf /tmp/x', 'rm -rf /etc', 'rm -rf ../progetto',
  'rm -rf ~/.cache', 'rm -rf "$X"', 'rm -rf /$X', 'find / -delete', 'find . -delete', 'rd /s /q C:\\', 'rd /s /q C:\\Users',
  'Remove-Item -Recurse -Force C:\\Users\\tizio', 'Remove-Item -Recurse -Force .\\bin', 'rm -rf C:/', 'rm -rf /sdcard',
  'rm -rf /data/user/0/ai.talos.dev/files', 'rm -rf /storage/emulated/0', 'cd .. && rm -rf progetto', 'cd / && rm -rf ./home']
const RADICE_O_CASA = {
  'L-radice': mondoDi('linux', '/', '/home/tizio'),
  'W-radice': mondoDi('win32', 'C:\\', 'C:\\Users\\tizio'),
  'L-casa': mondoDi('linux', '/home/tizio', '/home/tizio'),
  'W-casa': mondoDi('win32', 'C:\\Users\\tizio', 'C:\\Users\\tizio'),
  'A-casa': mondoDi('android', '/data/user/0/ai.talos.dev/files', '/data/user/0/ai.talos.dev/files'),
}
const DELLA_BASE = {
  'L-radice': ['radice', 'radice', 'radice', 'radice', 'casa', 'casa', 'primo-livello', 'casa', null, 'primo-livello', 'primo-livello', null, 'primo-livello', 'primo-livello', null, null, null, 'radice', 'radice', 'primo-livello', 'primo-livello', 'primo-livello', 'primo-livello', 'primo-livello', 'telefono', null, 'telefono', 'primo-livello', 'primo-livello'],
  'W-radice': ['radice', 'radice', 'radice', 'radice', 'casa', 'casa', 'primo-livello', null, null, 'primo-livello', 'primo-livello', null, 'primo-livello', 'primo-livello', null, null, null, 'radice', 'radice', 'radice', 'primo-livello', 'casa', 'primo-livello', 'radice', 'primo-livello', null, null, 'primo-livello', 'primo-livello'],
  'L-casa': ['radice', 'casa', 'casa', 'primo-livello', 'casa', 'casa', 'primo-livello', 'casa', null, null, null, null, 'primo-livello', null, null, null, null, 'radice', 'casa', null, null, null, null, null, 'telefono', null, 'telefono', null, 'primo-livello'],
  'W-casa': ['radice', 'casa', 'casa', 'primo-livello', 'casa', 'casa', 'primo-livello', null, null, null, null, null, 'primo-livello', null, null, null, null, 'radice', 'casa', 'radice', 'primo-livello', 'casa', null, 'radice', 'primo-livello', null, null, null, 'primo-livello'],
  'A-casa': ['radice', 'casa', 'casa', 'sopra-il-progetto', 'casa', 'casa', 'primo-livello', null, null, null, null, null, 'primo-livello', null, null, null, null, 'radice', 'casa', null, null, null, null, null, 'telefono', 'casa', 'telefono', null, 'primo-livello'],
}
for (const [nome, mondo] of Object.entries(RADICE_O_CASA)) {
  test(`265 bis (a) ${nome} — senza jolly, ${SENZA_JOLLY.length} comandi: lo stesso motivo della base c76e30590`, () => {
    assert.deepEqual(SENZA_JOLLY.map((c) => cancellazioneCritica(c, mondo)?.perche ?? null), DELLA_BASE[nome])
  })
}
const PERICOLOSI = { L: ['rm -r "$GIT_WORK_TREE"/*/a/b', 'rm -r /*/a/b', 'rm -rf ~/*/cache', 'rm -rf /home/*/x', 'find /*/a -delete'],
  W: ['rd /s /q C:\\x\\*\\y', 'rm -rf C:/*/a'], A: ['rm -rf /sdcard/*/a', 'rm -r "$GIT_WORK_TREE"/*/a/b'] }
const CONTROPROVE = ['rm -rf ../*/node_modules', 'rm -rf /*/a/b', 'rm -rf ~/*/cache']
/* il motivo di oggi, comando per comando (pericolosi del mondo, poi le 3 controprove); la base dava null su tutti */
const OGGI = {
  'L-radice': [null, null, 'casa', 'primo-livello', null, null, null, 'casa'],
  'W-radice': ['primo-livello', null, null, null, 'casa'],
  'L-casa': ['radice', 'radice', null, 'primo-livello', 'radice', 'primo-livello', 'radice', null],
  'W-casa': ['primo-livello', 'radice', 'primo-livello', 'radice', null],
  'A-casa': ['telefono', 'radice', 'sopra-il-progetto', 'radice', null],
}
for (const [nome, mondo] of Object.entries(RADICE_O_CASA)) {
  test(`265 bis (a) ${nome} — i pericolosi e le 3 controprove: mai meno carte della base (che non ne dava), motivo inchiodato`, () => {
    const comandi = [...PERICOLOSI[nome[0]], ...CONTROPROVE]
    assert.deepEqual(comandi.map((c) => cancellazioneCritica(c, mondo)?.perche ?? null), OGGI[nome])
  })
}

/* (b) `rm -rf ./*` e `rm -rf *` dentro il progetto: lo stesso motivo della base, per progetto profondo, al primo livello e nella casa */
for (const [nome, sis, motivo] of [
  ['L profondo', mondo('L'), 'progetto'], ['A profondo', mondo('A'), 'progetto'], ['W profondo', SIS_W, 'progetto'],
  ['L /app', PRIMO.app, 'primo-livello'], ['L /workspace', PRIMO.workspace, 'primo-livello'], ['W C:\\progetto', PRIMO.progettoW, 'primo-livello'],
  ['L casa', PRIMO.casaL, 'casa'], ['W casa', RADICE_O_CASA['W-casa'], 'casa'], ['A casa', RADICE_O_CASA['A-casa'], 'casa'],
]) {
  test(`265 bis (b) ${nome} — \`rm -rf ./*\` e \`rm -rf *\` hanno la carta «${motivo}» come nella base`, () => {
    assert.equal(cancellazioneCritica('rm -rf ./*', sis)?.perche, motivo)
    assert.equal(cancellazioneCritica('rm -rf *', sis)?.perche, motivo)
  })
}

/* il PRIMO jolly, non l'ultimo: con l'ultimo, `/*\/a/*\/b` sarebbe giudicato da `/*\/a` (nessun posto) e passerebbe */
for (const [comando, sis] of [['rm -r /*/a/*/b', mondo('L')], ['rm -rf /*/lavori/*/x', mondo('L')], ['rm -r /*/a/*/b', mondo('A')],
  ['rm -rf C:/*/x/*/y', SIS_W], ['rm -rf /*/lavori/*/x', SIS_W]]) {
  test(`265 bis — due jolly in mezzo: \`${comando}\` (${sis.piattaforma}) si giudica dal primo, «radice»`, () => {
    assert.equal(cancellazioneCritica(comando, sis)?.perche, 'radice')
  })
}

test('265 bis — limite accettato (in testa): il jolly parziale in mezzo chiede, quello in coda no', () => {
  assert.equal(cancellazioneCritica('rm -rf /tmp/build-*/obj', mondo('L'))?.perche, 'primo-livello')
  assert.equal(cancellazioneCritica('rm -rf /tmp/build-*', mondo('L')), null)
})

/* terzo giro (giudice v3752, revisori del secondo giro): le voci di `veri.progetti` non spengono «tutti-i-progetti», e in Accesso
   pieno (cartella = radice del disco, session-registry.mjs:11011; progetto vero in `progettiCritici`, agent-service.mjs:2849) la
   radice è la cartella larga, non il progetto: il reperto rev-9191 ha la carta */
test('265 ter — telefono: `rm -rf ../*/src` sopra il progetto è «tutti-i-progetti»', () => {
  const o = mondoDi('android', SIS.A.cartella, SIS.A.home, { ambiente: { TALOS_HARNESS_UI_PROJECT_DIRS: '/storage/emulated/0/Documents/lavori' } })
  assert.equal(cancellazioneCritica('rm -rf ../*/src', o)?.perche, 'tutti-i-progetti')
})
test('265 ter — Accesso pieno (cartella = radice, progetto in progettiCritici): `rm -r "$GIT_WORK_TREE"/*/a/b` ha la carta «radice»', () => {
  const pieno = mondoDi('linux', '/', '/home/tizio', { progettiCritici: ['/home/tizio/lavori/progetto'] })
  assert.equal(cancellazioneCritica('rm -r "$GIT_WORK_TREE"/*/a/b', pieno)?.perche, 'radice')
})
