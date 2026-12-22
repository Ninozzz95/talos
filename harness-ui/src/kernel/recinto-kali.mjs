/*
 * ⛔⛔ TALOS Cyber, fase B2 (owner 15/12/2026, giudice/ricerche/PIANO-CYBER-B-KALI.md «B2») — il recinto di rete di TALOS-Kali.
 *
 * SOLO la generazione dei comandi: nessuna esecuzione qui. In futuro li eseguirà `casa-kali.mjs` dentro TALOS-Kali, come root,
 *   con la sua `spawnFn`; ogni passo è un argv (mai una stringa per la shell), uno stdin o un file da scrivere.
 *   · `talos-ambito`: una sola veth verso il proxy dell'ambito (kernel/proxy-ambito.mjs, che ascolta sul lato fuori), NESSUNA rotta
 *     d'uscita, nessun DNS diretto (resolv.conf del netns verso 127.0.0.1, dove nessuno ascolta), IPv6 spento, nft che lascia
 *     uscire solo il TCP verso IP e porta del proxy. Fuori, nft non inoltra niente da/verso la veth e accetta solo la porta del proxy.
 *   · `talos-quarantena`: solo loopback (per l'analisi statica dei campioni, B6).
 *   · nmap SOLO `-sT -Pn` via proxychains (decisione dell'owner, domanda 2: niente scansioni grezze nella prima uscita), come utente
 *     `talos` (senza privilegi per i socket grezzi), con opzioni da un elenco CHIUSO e bersagli/porte dentro l'ambito.
 */
import { preparaAmbito, interpretaBersaglio, inRete } from './proxy-ambito.mjs';

export const NS_AMBITO = 'talos-ambito';
export const NS_QUARANTENA = 'talos-quarantena';
export const VETH_FUORI = 'talos-px0';
export const VETH_DENTRO = 'talos-px1';
export const IP_PROXY = '10.231.77.1';
export const IP_DENTRO = '10.231.77.2';
export const PREFISSO_VETH = 30;
export const PORTA_PROXY = 18080;
export const UTENTE_STRUMENTI = 'talos';
export const FILE_PROXYCHAINS = '/etc/talos/proxychains-ambito.conf';
export const FILE_RESOLV_AMBITO = `/etc/netns/${NS_AMBITO}/resolv.conf`;
/** Giro 2 di B2: dove ascolta il proxy dell'ambito, `creaProxyAmbito().avvia({ host: '127.0.0.1', anche: [IP_PROXY] })`; la veth punta al secondo. */
export const INDIRIZZI_ASCOLTO_PROXY = Object.freeze(['127.0.0.1', IP_PROXY]);

function portaValida(p) {
  if (!Number.isInteger(p) || p < 1 || p > 65535) throw new Error(`porta del proxy non valida: ${p}`);
  return p;
}

/** I passi per creare `talos-ambito` e la veth verso il proxy. */
export function comandiRecintoAmbito({ portaProxy = PORTA_PROXY } = {}) {
  portaValida(portaProxy);
  const dentro = (...argv) => ({ argv: ['ip', 'netns', 'exec', NS_AMBITO, ...argv] });
  return [
    { argv: ['ip', 'netns', 'add', NS_AMBITO] },
    { file: FILE_RESOLV_AMBITO, contenuto: 'nameserver 127.0.0.1\noptions attempts:1 timeout:1\n', modo: 0o644 },
    /* giro 2 di B2: prima le regole (dentro e fuori), poi la veth e i «link up»: nessun istante con un'interfaccia accesa e senza recinto */
    dentro('sysctl', '-w', 'net.ipv6.conf.all.disable_ipv6=1'),
    dentro('sysctl', '-w', 'net.ipv6.conf.default.disable_ipv6=1'),
    {
      ...dentro('nft', '-f', '-'),
      stdin: [
        'table inet talos_ambito {',
        '  chain uscita { type filter hook output priority 0; policy drop;',
        '    oif "lo" accept',
        `    ip daddr ${IP_PROXY} tcp dport ${portaProxy} accept`,
        '  }',
        '  chain entrata { type filter hook input priority 0; policy drop;',
        '    iif "lo" accept',
        `    ip saddr ${IP_PROXY} tcp sport ${portaProxy} ct state established accept`,
        '  }',
        '  chain inoltro { type filter hook forward priority 0; policy drop;',
        '  }',
        '}',
        '',
      ].join('\n'),
    },
    {
      argv: ['nft', '-f', '-'],
      stdin: [
        'table inet talos_recinto {',
        '  chain entrata { type filter hook input priority 0; policy accept;',
        `    iifname "${VETH_FUORI}" ip daddr ${IP_PROXY} tcp dport ${portaProxy} accept`,
        `    iifname "${VETH_FUORI}" drop`,
        '  }',
        '  chain inoltro { type filter hook forward priority 0; policy accept;',
        `    iifname "${VETH_FUORI}" drop`,
        `    oifname "${VETH_FUORI}" drop`,
        '  }',
        '}',
        '',
      ].join('\n'),
    },
    { argv: ['ip', 'link', 'add', VETH_FUORI, 'type', 'veth', 'peer', 'name', VETH_DENTRO] },
    { argv: ['ip', 'link', 'set', VETH_DENTRO, 'netns', NS_AMBITO] },
    { argv: ['ip', 'addr', 'add', `${IP_PROXY}/${PREFISSO_VETH}`, 'dev', VETH_FUORI] },
    { argv: ['ip', 'link', 'set', VETH_FUORI, 'up'] },
    { argv: ['ip', '-n', NS_AMBITO, 'link', 'set', 'lo', 'up'] },
    { argv: ['ip', '-n', NS_AMBITO, 'addr', 'add', `${IP_DENTRO}/${PREFISSO_VETH}`, 'dev', VETH_DENTRO] },
    { argv: ['ip', '-n', NS_AMBITO, 'link', 'set', VETH_DENTRO, 'up'] },
  ];
}

/** I passi per creare `talos-quarantena`: solo loopback, nient'altro. */
export function comandiRecintoQuarantena() {
  return [
    { argv: ['ip', 'netns', 'add', NS_QUARANTENA] },
    { argv: ['ip', '-n', NS_QUARANTENA, 'link', 'set', 'lo', 'up'] },
    { argv: ['ip', 'netns', 'exec', NS_QUARANTENA, 'sysctl', '-w', 'net.ipv6.conf.all.disable_ipv6=1'] },
    {
      argv: ['ip', 'netns', 'exec', NS_QUARANTENA, 'nft', '-f', '-'],
      stdin: 'table inet talos_quarantena {\n  chain uscita { type filter hook output priority 0; policy drop;\n    oif "lo" accept\n  }\n}\n',
    },
  ];
}

/** I passi per togliere il recinto (la veth si toglie da sola con un capo). */
export function comandiSmontaRecinto() {
  return [
    { argv: ['nft', 'delete', 'table', 'inet', 'talos_recinto'], puoFallire: true },
    { argv: ['ip', 'link', 'del', VETH_FUORI], puoFallire: true },
    { argv: ['ip', 'netns', 'del', NS_AMBITO], puoFallire: true },
    { argv: ['ip', 'netns', 'del', NS_QUARANTENA], puoFallire: true },
    /* giro 2 di B2: ip netns del non toglie /etc/netns/<nome>: il resolv.conf del recinto non resta in giro */
    { argv: ['rm', '-f', '--', FILE_RESOLV_AMBITO], puoFallire: true },
    { argv: ['rmdir', '--', `/etc/netns/${NS_AMBITO}`], puoFallire: true },
  ];
}

/** La configurazione di proxychains: una sola via, SOCKS5 col nome (proxy_dns), nessuna rete «locale» che salti il proxy. */
export function confProxychains({ portaProxy = PORTA_PROXY } = {}) {
  portaValida(portaProxy);
  return ['strict_chain', 'proxy_dns', 'remote_dns_subnet 224', 'tcp_read_time_out 15000', 'tcp_connect_time_out 8000', '', '[ProxyList]',
    `socks5 ${IP_PROXY} ${portaProxy}`, ''].join('\n');
}

const OPZIONI_NMAP_AMMESSE = new Set(['-sV', '--open', '--reason', '-v', '-T2', '-T3', '-T4']);

/**
 * L'argv di nmap nel recinto: `-sT -Pn -n` fissi, opzioni da un elenco CHIUSO (niente -sS/-sU/-O/--script/-e/-S/-D/--send-eth…),
 *   bersagli e porte dentro l'ambito. Lancia altrimenti.
 */
export function argvNmapNelRecinto({ ambito, bersagli = [], porte = [], opzioni = [] } = {}) {
  const A = ambito?.host instanceof Set ? ambito : preparaAmbito(ambito);
  for (const o of opzioni) if (!OPZIONI_NMAP_AMMESSE.has(o)) throw new Error(`opzione di nmap non ammessa nel recinto: ${o}`);
  if (!bersagli.length || !porte.length) throw new Error('servono bersagli e porte');
  for (const p of porte) if (!A.porte.has(p)) throw new Error(`porta fuori ambito: ${p}`);
  for (const t of bersagli) {
    const b = interpretaBersaglio(t);
    const dentro = b.nome ? A.host.has(b.nome) : b.ip ? A.reti.some((r) => inRete(b.ip, r)) : false;
    if (!dentro || String(t).startsWith('-')) throw new Error(`bersaglio fuori ambito: ${t}`);
  }
  return ['ip', 'netns', 'exec', NS_AMBITO, 'runuser', '-u', UTENTE_STRUMENTI, '--', 'proxychains4', '-q', '-f', FILE_PROXYCHAINS,
    'nmap', '-sT', '-Pn', '-n', ...opzioni, '-p', porte.join(','), '--', ...bersagli];
}
