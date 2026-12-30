/* EV-1: la scheda «Creazioni» delle Impostazioni, montata da Evolution solo a porte accese. Tolta da `settings-view.ts` per il
   cricchetto delle taglie (comportamento identico): la vista chiede qui se la scheda c'è e se la sezione scelta è la sua. */
export interface EstensioneCreazioni {
  tab: HTMLButtonElement; option: HTMLOptionElement; panel: HTMLElement;
  apri: () => void; chiudi: () => void; cerca: (testo: string) => void;
}

export interface PostoCreazioni {
  attuale(): EstensioneCreazioni | undefined;
  monta(nuova?: EstensioneCreazioni): void;
  /** `true`: la sezione è quella delle creazioni e la vista non deve ridisegnare le sue. */
  seleziona(id: string): boolean;
}

export function creaPostoCreazioni(k: { list: HTMLElement; mobile: HTMLSelectElement; screen: HTMLElement;
  choose: (id: string) => void; select: (id: string) => void; entra: () => void }): PostoCreazioni {
  let creazioni: EstensioneCreazioni | undefined;
  return {
    attuale: () => creazioni,
    monta(nuova?: EstensioneCreazioni) {
      creazioni?.chiudi();
      creazioni?.tab.remove();
      creazioni?.option.remove();
      creazioni?.panel.remove();
      creazioni = nuova;
      if (nuova) {
        k.list.append(nuova.tab);
        k.mobile.append(nuova.option);
        k.screen.append(nuova.panel);
        nuova.tab.onclick = () => k.choose('creazioni');
      }
      if (!nuova && k.screen.dataset.settingsSection === 'creazioni') k.select('appearance');
    },
    seleziona(id: string) {
      if (!creazioni) return false;
      const attiva = id === 'creazioni';
      creazioni.tab.setAttribute('aria-selected', String(attiva));
      creazioni.tab.tabIndex = attiva ? 0 : -1;
      creazioni.panel.hidden = !attiva;
      if (attiva) {
        k.screen.dataset.settingsSection = id;
        k.entra();
        k.mobile.value = id;
        creazioni.apri();
        return true;
      }
      creazioni.chiudi();
      return false;
    },
  };
}
