/**
 * Solo per i test: l'argv che `TalosOperazioniPrivilegiate.kt` costruisce per ogni operazione, così le prove scritte
 * quando il TypeScript mandava l'argv grezzo continuano a leggere il comando vero. L'esattezza di questa tabella contro
 * il nativo la prova `TalosOperazioniPrivilegiateTest` (JVM); l'elenco delle operazioni `ponteOperazioniTipate.test.ts`.
 */
export function argvDellOperazione(o: Record<string, unknown>): string[] {
    const su = o.enabled === true
    switch (o.op) {
        case 'wifi.set': return ['cmd', 'wifi', 'set-wifi-enabled', su ? 'enabled' : 'disabled']
        case 'bluetooth.set': return ['cmd', 'bluetooth_manager', su ? 'enable' : 'disable']
        case 'airplane.set': return ['cmd', 'connectivity', 'airplane-mode', su ? 'enable' : 'disable']
        case 'powerSaving.set': return ['settings', 'put', 'global', 'low_power', su ? '1' : '0']
        case 'dnd.set': return ['cmd', 'notification', 'set_dnd', String(o.mode)]
        case 'setting.read': return ['settings', 'get', 'system', String(o.key)]
        case 'setting.write': return ['settings', 'put', 'system', String(o.key), String(o.value)]
        case 'brightness.readPercent': return ['cmd', 'display', 'get-brightness', '--unit', 'percentage']
        case 'brightness.setPercent': return ['cmd', 'display', 'set-brightness', String(o.value), '--unit', 'percentage']
        case 'state.read': return ['dumpsys', String(o.service)]
        case 'apps.list': return [
            'cmd', 'package', 'query-activities', '--brief',
            '-a', 'android.intent.action.MAIN', '-c', 'android.intent.category.LAUNCHER',
        ]
        default: throw new Error(`operazione non nel catalogo: ${String(o.op)}`)
    }
}
