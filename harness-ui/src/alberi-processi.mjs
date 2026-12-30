function indicizzaFigli(tabella) {
  const figli = new Map();
  for (const [pid, { ppid }] of tabella) {
    if (pid === ppid) continue;
    const lista = figli.get(ppid);
    if (lista) lista.push(pid);
    else figli.set(ppid, [pid]);
  }
  return figli;
}

/** One snapshot only. Missing roots never trigger a scan of the process table. */
export function creaLettoreAlberi(tabella) {
  let figli;
  return (radice) => {
    if (!tabella.get(radice)) return null;
    figli ??= indicizzaFigli(tabella);
    const visti = new Set([radice]);
    // Set iteration visits new entries in insertion order, so it doubles as the breadth-first queue.
    for (const pid of visti) {
      const lista = figli.get(pid);
      if (!lista) continue;
      const padre = tabella.get(pid);
      for (const figlio of lista) {
        if (visti.has(figlio)) continue;
        const r = tabella.get(figlio);
        if (padre.nato && r.nato && r.nato < padre.nato) continue; // Reused PID.
        visti.add(figlio);
      }
    }
    return visti;
  };
}

/** Keep the individual trees for totals and their union for a single socket lookup. */
export function alberiPerRadice(tabella, radici) {
  const leggi = creaLettoreAlberi(tabella);
  const alberi = new Map();
  const pidAlberi = new Set();
  for (const radice of radici) {
    if (alberi.has(radice)) continue;
    const albero = leggi(radice);
    alberi.set(radice, albero);
    if (albero) for (const pid of albero) pidAlberi.add(pid);
  }
  return { alberi, pidAlberi };
}
