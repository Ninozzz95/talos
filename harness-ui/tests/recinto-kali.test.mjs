/*
 * TALOS Cyber B2 (15/12/2026): il recinto di rete di TALOS-Kali. Solo generazione di comandi: qui non si esegue niente
 *   (nessun ip netns, nessun wsl.exe). ATT_ROOT = la cartella harness-ui da provare.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = process.env.ATT_ROOT ?? fileURLToPath(new URL('..', import.meta.url));
const FILE = join(ROOT, 'src/kernel/recinto-kali.mjs');
const R = await import(pathToFileURL(FILE).href);
const AMBITO = { host: ['in-ambito.test'], ip: ['198.51.100.20', '203.0.113.0/28'], porte: [80, 443] };

test('il modulo non esegue niente: nessun child_process, nessuna shell', () => {
  const testo = readFileSync(FILE, 'utf8');
  assert.doesNotMatch(testo, /child_process|\bspawn\(|execSync|execFileSync|wsl\.exe/);
  const passi = [...R.comandiRecintoAmbito(), ...R.comandiRecintoQuarantena(), ...R.comandiSmontaRecinto()];
  for (const p of passi) {
    if (p.argv) {
      assert.ok(['ip', 'nft', 'rm', 'rmdir'].includes(p.argv[0]), p.argv.join(' '));
      /* giro 2 di B2: rm e rmdir solo nella cartella del netns, senza -r, dopo «--» */
      if (['rm', 'rmdir'].includes(p.argv[0])) assert.ok(!p.argv.includes('-r') && !p.argv.includes('-rf') && p.argv.at(-2) === '--' && p.argv.at(-1).startsWith('/etc/netns/talos-ambito'), p.argv.join(' '));
      assert.ok(!p.argv.some((a) => /^(sh|bash|-c)$/.test(a)), p.argv.join(' '));
      assert.ok(!p.argv.some((a) => /orca|Ubuntu/i.test(a)));
    } else assert.ok(p.file && typeof p.contenuto === 'string');
  }
});

test('talos-ambito: una veth verso il proxy, nessuna rotta d uscita, niente DNS diretto, IPv6 spento, solo TCP al proxy', () => {
  const passi = R.comandiRecintoAmbito({ portaProxy: 18080 });
  const righe = passi.filter((p) => p.argv).map((p) => p.argv.join(' '));
  assert.ok(!righe.some((r) => /\broute\b/.test(r)), 'nessuna rotta, tanto meno di default');
  assert.equal(righe.filter((r) => /type veth/.test(r)).length, 1);
  assert.ok(righe.includes('ip netns exec talos-ambito sysctl -w net.ipv6.conf.all.disable_ipv6=1'));
  const resolv = passi.find((p) => p.file === R.FILE_RESOLV_AMBITO);
  assert.match(resolv.contenuto, /^nameserver 127\.0\.0\.1$/m);
  assert.equal(resolv.contenuto.match(/nameserver/g).length, 1);
  const dentro = passi.find((p) => p.argv?.[3] === 'talos-ambito' && p.argv.includes('nft')).stdin;
  assert.match(dentro, /hook output priority 0; policy drop;/);
  const accetti = dentro.split('\n').filter((l) => /accept/.test(l)).map((l) => l.trim());
  assert.deepEqual(accetti, ['oif "lo" accept', 'ip daddr 10.231.77.1 tcp dport 18080 accept', 'iif "lo" accept', 'ip saddr 10.231.77.1 tcp sport 18080 ct state established accept']);
  const fuori = passi.find((p) => p.argv?.[0] === 'nft').stdin;
  assert.match(fuori, /iifname "talos-px0" drop/);
  assert.match(fuori, /hook forward[^\n]*\n\s*iifname "talos-px0" drop\n\s*oifname "talos-px0" drop/);
  assert.throws(() => R.comandiRecintoAmbito({ portaProxy: 0 }), { message: 'porta del proxy non valida: 0' });
});

test('talos-quarantena: solo loopback', () => {
  const passi = R.comandiRecintoQuarantena();
  const testo = passi.map((p) => `${p.argv.join(' ')}\n${p.stdin ?? ''}`).join('\n');
  assert.doesNotMatch(testo, /veth|route|10\.231/);
  assert.match(testo, /ip -n talos-quarantena link set lo up/);
  assert.match(testo, /policy drop;\n\s*oif "lo" accept\n/);
});

test('proxychains: una sola via SOCKS5 col nome risolto dal proxy, nessuna rete locale che lo salti', () => {
  const c = R.confProxychains({ portaProxy: 18080 });
  assert.match(c, /^strict_chain$/m);
  assert.match(c, /^proxy_dns$/m);
  assert.doesNotMatch(c, /localnet|dynamic_chain|random_chain/);
  const vie = c.split('[ProxyList]')[1].trim().split('\n');
  assert.deepEqual(vie, ['socks5 10.231.77.1 18080']);
});

test('nmap: solo -sT -Pn via proxychains come utente talos, opzioni chiuse, bersagli e porte in ambito', () => {
  const a = R.argvNmapNelRecinto({ ambito: AMBITO, bersagli: ['in-ambito.test', '203.0.113.5'], porte: [443], opzioni: ['-sV'] });
  assert.deepEqual(a.slice(0, 13), ['ip', 'netns', 'exec', 'talos-ambito', 'runuser', '-u', 'talos', '--', 'proxychains4', '-q', '-f', R.FILE_PROXYCHAINS, 'nmap']);
  assert.deepEqual(a.slice(13, 16), ['-sT', '-Pn', '-n']);
  assert.deepEqual(a.slice(-3), ['--', 'in-ambito.test', '203.0.113.5']);
  for (const o of ['-sS', '-sU', '-O', '--script', '-sC', '-e', '-S', '-D', '--send-eth', '-sA', '-sI', '-b', '--traceroute', '-PE', '-sn', '-6', '-iL']) {
    assert.throws(() => R.argvNmapNelRecinto({ ambito: AMBITO, bersagli: ['in-ambito.test'], porte: [443], opzioni: [o] }), /non ammessa/, o);
  }
  for (const t of ['evil.test', '127.0.0.1', '203.0.113.99', '2130706433', '-oN/tmp/x', 'x.in-ambito.test']) {
    assert.throws(() => R.argvNmapNelRecinto({ ambito: AMBITO, bersagli: [t], porte: [443] }), /fuori ambito/, t);
  }
  assert.throws(() => R.argvNmapNelRecinto({ ambito: AMBITO, bersagli: ['in-ambito.test'], porte: [22] }), /porta fuori ambito/);
});

/* ---- giro 2 di B2 (16/12/2026): VERIFICA-A1R2-B1R2-B2.md, recinto ---- */
test('RC-1 le regole nft si caricano PRIMA di ogni «link set … up», e nel netns c è una chain forward con policy drop', () => {
  const passi = R.comandiRecintoAmbito({ portaProxy: 18080 });
  const su = passi.findIndex((p) => p.argv?.includes('link') && p.argv.includes('set') && p.argv.at(-1) === 'up');
  const nft = passi.map((p, i) => (p.argv?.includes('nft') ? i : -1)).filter((i) => i >= 0);
  assert.equal(nft.length, 2);
  assert.ok(su > 0 && nft.every((i) => i < su), `nft ${nft} prima di up ${su}`);
  const dentro = passi.find((p) => p.argv?.[3] === 'talos-ambito' && p.argv.includes('nft')).stdin;
  assert.match(dentro, /chain inoltro \{ type filter hook forward priority 0; policy drop;/);
  assert.ok(passi.findIndex((p) => p.argv?.join(' ') === 'ip netns add talos-ambito') < nft[0], 'il netns esiste prima del suo nft');
});

test('RC-2 smonta toglie anche /etc/netns/talos-ambito (resolv.conf), con argv e «--»', () => {
  const righe = R.comandiSmontaRecinto().map((p) => ({ r: p.argv.join(' '), f: p.puoFallire }));
  assert.ok(righe.some((x) => x.r === `rm -f -- ${R.FILE_RESOLV_AMBITO}` && x.f), 'resolv.conf tolto');
  assert.ok(righe.some((x) => x.r === 'rmdir -- /etc/netns/talos-ambito' && x.f), 'la cartella del netns tolta');
});

test('RC-3 il proxy ascolta su 127.0.0.1 e sul lato fuori della veth (10.231.77.1), indirizzi validi per avvia', async () => {
  const { indirizzoDiAscoltoValido } = await import(pathToFileURL(join(ROOT, 'src/kernel/proxy-ambito.mjs')).href);
  assert.deepEqual(R.INDIRIZZI_ASCOLTO_PROXY, ['127.0.0.1', R.IP_PROXY]);
  assert.ok(R.INDIRIZZI_ASCOLTO_PROXY.every(indirizzoDiAscoltoValido));
  for (const no of ['0.0.0.0', '::', '0', '10.231.77.1 ', 'localhost', '255.255.255.255']) assert.equal(indirizzoDiAscoltoValido(no), false, no);
});
