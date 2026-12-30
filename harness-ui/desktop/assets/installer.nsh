; F7-2 (owner 27/09/2026, «NSIS assistito + benvenuto in app», «Mostra l'AGPL con "Avanti"»): l'installer assistito di
; electron-builder 26.16.1 (templates/nsis/assistedInstaller.nsh) — benvenuto, licenza, installazione, fine con «Avvia
; TALOS». Le immagini (assets/installerSidebar.bmp, installerHeader.bmp) le genera scripts/genera-immagini-installer.mjs col
; font e il marchio della app; il testo della licenza scripts/genera-licenza-installer.mjs dal LICENSE del repository.
; Colori Forge (riga 13 dell'owner, bozzetto Forge approvato il 19/12/2026, schermata «Installatore classico (Forge)»):
; fondo e accento dal seme di frontend/src/styles/temi.css:65 (#080b11, #c98b32), gli stessi del fondo delle immagini; il
; testo resta F3F1EC come nel bozzetto (.nsis .dx). MUI_INSTFILESPAGE_COLORS = colori del registro dei dettagli, e con
; MUI_INSTFILESPAGE_PROGRESSBAR "colored" anche della barra (NSIS, InstProgressFlags colored: i colori di InstallColors).
!define MUI_BGCOLOR "080B11"
!define MUI_TEXTCOLOR "F3F1EC"
!define MUI_INSTFILESPAGE_COLORS "C98B32 080B11"
!define MUI_INSTFILESPAGE_PROGRESSBAR "colored"
; Seen in Windows Sandbox on 19/12/2026 (Windows 11, visual styles on): «colored» alone left the bar GREEN, because a themed
; progress bar ignores PBM_SETBARCOLOR, and the «Avvia TALOS» label on the finish page was dark text on 080B11, because a
; themed check box ignores SetCtlColors (NSIS bug #443, Modern UI 2 Pages/Finish.nsh:415). MUI_FORCECLASSICCONTROLS makes
; Finish.nsh drop the theme from that check box always, not only in high contrast; the bar gets the same in TalosBarraForge.
!define MUI_FORCECLASSICCONTROLS
; The license text box in the Forge body too (Modern UI 2 Pages/License.nsh:21-24: MUI_LICENSEPAGE_BGCOLOR becomes
; LicenseBkColor, which NSIS sends to the rich edit as EM_SETBKGNDCOLOR). Its text colour is set in TalosLicenzaForge.
!define MUI_LICENSEPAGE_BGCOLOR "080B11"

; Full-width Forge body on the inner pages (license, install, uninstall). Modern UI 2 gets a dark body edge to edge only on
; welcome and finish, by creating them in the full-window placeholder 1044 (Pages/Welcome.nsh:125, Pages/Finish.nsh:263;
; Pages.nsh:118-140 hides the header and branding around them). The inner pages live in 1018, which sits inside a light
; margin of the outer window: that margin was the grey frame seen in the Sandbox on 19/12/2026. Here the page itself is
; stretched over the margin, from the bottom of the header background 1034 to the top of the standard line 1035 and across
; the whole client width (Interface.nsh:258, :275), and its controls are shifted back by the same amount, so they stay where
; Modern UI 2 put them. NSIS rebuilds a page each time it is shown, so this runs on every show and never accumulates.
; Uses $0-$9, saved and restored. Body 080B11, text F3F1EC, as in the approved mock-up (.nsis .dx).
; This file is included before electron-builder loads LogicLib and WinMessages (both have an include guard, so loading
; them here is harmless); un.TalosBarraForge below is compiled where it is written, so it needs them now.
!include LogicLib.nsh
!include WinMessages.nsh
!macro TalosCorpoForge
  Push $0
  Push $1
  Push $2
  Push $3
  Push $4
  Push $5
  Push $6
  Push $7
  Push $8
  Push $9
  LockWindow on
  FindWindow $0 "#32770" "" $HWNDPARENT
  System::Call '*(i,i,i,i) p.r9'
  GetDlgItem $1 $HWNDPARENT 1034
  System::Call 'user32::GetWindowRect(p r1, p r9)'
  System::Call 'user32::MapWindowPoints(p 0, p $HWNDPARENT, p r9, i 2)'
  System::Call '*$9(i,i,i,i.r6)'
  GetDlgItem $1 $HWNDPARENT 1035
  System::Call 'user32::GetWindowRect(p r1, p r9)'
  System::Call 'user32::MapWindowPoints(p 0, p $HWNDPARENT, p r9, i 2)'
  System::Call '*$9(i,i.r7)'
  ; The branding text «TALOS» (1028) sits on that line, a little above it: the body stops above it, so it is never cut.
  GetDlgItem $1 $HWNDPARENT 1028
  System::Call 'user32::GetWindowRect(p r1, p r9)'
  System::Call 'user32::MapWindowPoints(p 0, p $HWNDPARENT, p r9, i 2)'
  System::Call '*$9(i,i.r5)'
  ${If} $5 < $7
    StrCpy $7 $5
  ${EndIf}
  System::Call 'user32::GetClientRect(p $HWNDPARENT, p r9)'
  System::Call '*$9(i,i,i.r8)'
  System::Call 'user32::GetWindowRect(p r0, p r9)'
  System::Call 'user32::MapWindowPoints(p 0, p $HWNDPARENT, p r9, i 2)'
  System::Call '*$9(i.r2,i.r3)'
  IntOp $3 $3 - $6
  FindWindow $1 "" "" $0
  ${DoWhile} $1 <> 0
    System::Call 'user32::GetWindowRect(p r1, p r9)'
    System::Call 'user32::MapWindowPoints(p 0, p r0, p r9, i 2)'
    System::Call '*$9(i.r4,i.r5)'
    IntOp $4 $4 + $2
    IntOp $5 $5 + $3
    System::Call 'user32::SetWindowPos(p r1, p 0, i r4, i r5, i 0, i 0, i 0x15)'
    FindWindow $1 "" "" $0 $1
  ${Loop}
  IntOp $7 $7 - $6
  System::Call 'user32::SetWindowPos(p r0, p 0, i 0, i r6, i r8, i r7, i 0x14)'
  System::Free $9
  SetCtlColors $0 F3F1EC 080B11
  GetDlgItem $1 $0 1006
  SetCtlColors $1 F3F1EC 080B11
  GetDlgItem $1 $0 1040
  SetCtlColors $1 F3F1EC 080B11
  LockWindow off
  System::Call 'user32::RedrawWindow(p $HWNDPARENT, p 0, p 0, i 0x185)'
  Pop $9
  Pop $8
  Pop $7
  Pop $6
  Pop $5
  Pop $4
  Pop $3
  Pop $2
  Pop $1
  Pop $0
!macroend

; The progress bar (1004) in the Forge colours. It ignores PBM_SETBARCOLOR while themed, so its theme goes first (COLORREF is
; 0x00BBGGRR: C98B32 -> 0x00328BC9; the track is the Forge line 27313E -> 0x003E3127, temi.css seme-linea, so the empty part
; stays visible on the 080B11 body).
!macro TalosBarraForgeColori
  Push $0
  Push $1
  FindWindow $0 "#32770" "" $HWNDPARENT
  GetDlgItem $1 $0 1004
  System::Call 'UXTHEME::SetWindowTheme(pr1,w" ",w" ")'
  SendMessage $1 ${PBM_SETBARCOLOR} 0 0x00328BC9
  SendMessage $1 ${PBM_SETBKCOLOR} 0 0x003E3127
  Pop $1
  Pop $0
!macroend

; The uninstaller's progress page. Between its welcome and its progress page electron-builder puts its install-mode page
; (assistedInstaller.nsh:67-77, multiUserUi.nsh:145), which takes any MUI_PAGE_CUSTOMFUNCTION_SHOW defined before it, so
; the progress page cannot get a SHOW function from here. It is painted by a hidden uninstall section of ours, compiled
; here, before uninstaller.nsh (installer.nsi:130-131): so it is the FIRST uninstall section and runs as soon as the page
; is on screen. Giro 3 painted it from customUnInstall, which runs after un.checkAppRunning: in the Sandbox that check
; (several PowerShell starts, allowOnlyOneInstallerInstance.nsh:48-71) took seconds, and the page stayed light meanwhile.
; The functions are written inside the welcome page macro because System::Call compiled at the top of this file would bind
; the System plugin before electron-builder adds its own plugin directory («Plugin command System::Call conflicts with a
; plugin in another directory»); the pages come after it.
!macro customUnWelcomePage
  Function un.TalosBarraForge
    !insertmacro TalosCorpoForge
    !insertmacro TalosBarraForgeColori
  FunctionEnd
  Section "-un.TalosAvanzamentoForge"
    ${IfNot} ${Silent}
      Call un.TalosBarraForge
    ${EndIf}
  SectionEnd
  ; Our own welcome text: the Italian one of NSIS says «Questa programma» (Modern UI 2 Pages/Welcome.nsh: MUI_WELCOMEPAGE_TEXT
  ; defaults to $(MUI_UNTEXT_WELCOME_INFO_TEXT) of the language file; ours does not touch NSIS's files).
  !define MUI_WELCOMEPAGE_TEXT "$(TalosDisBenvenutoTesto)"
  !insertmacro MUI_UNPAGE_WELCOME
  ; The data question, as a dark page of ours after the welcome (it replaces the system MessageBox of customUnInit). Pages
  ; never run when silent (NSIS manual, 4.5), so /S and the update (/S --updated) keep the data: $PulisciDatiUtente stays 0.
  ; «Keep» is checked by default, so Enter keeps; deleting is a second, explicit radio that says what goes away.
  Function un.TalosDatiCrea
    ${GetParameters} $R0
    ${GetOptions} $R0 "--updated" $R1
    ${IfNot} ${Errors}
      Abort
    ${EndIf}
    !insertmacro MUI_HEADER_TEXT "$(TalosDatiTitolo)" "$(TalosDatiSottotitolo)"
    nsDialogs::Create 1018
    Pop $R2
    ${NSD_CreateLabel} 0 0 100% 12u "$(TalosDatiDomanda)"
    Pop $R3
    ${NSD_CreateRadioButton} 0 18u 100% 12u "$(TalosDatiTieni)"
    Pop $TalosDatiTieni
    ${NSD_CreateLabel} 12u 31u 95% 12u "$(TalosDatiTieniDettaglio)"
    Pop $R4
    ${NSD_CreateRadioButton} 0 50u 100% 12u "$(TalosDatiElimina)"
    Pop $TalosDatiElimina
    ${NSD_CreateLabel} 12u 63u 95% 56u "$(TalosDomandaDati)"
    Pop $R5
    ${NSD_Check} $TalosDatiTieni
    ; Themed radio buttons ignore SetCtlColors (NSIS bug #443, the reason of MUI_FORCECLASSICCONTROLS above): classic ones.
    System::Call 'UXTHEME::SetWindowTheme(p $TalosDatiTieni, w " ", w " ")'
    System::Call 'UXTHEME::SetWindowTheme(p $TalosDatiElimina, w " ", w " ")'
    SetCtlColors $TalosDatiTieni F3F1EC 080B11
    SetCtlColors $TalosDatiElimina F3F1EC 080B11
    SetCtlColors $R3 F3F1EC 080B11
    SetCtlColors $R4 A4A8AD 080B11
    SetCtlColors $R5 A4A8AD 080B11
    !insertmacro TalosCorpoForge
    nsDialogs::Show
  FunctionEnd
  Function un.TalosDatiLascia
    ${NSD_GetState} $TalosDatiElimina $R0
    ${If} $R0 == ${BST_CHECKED}
      StrCpy $PulisciDatiUtente "1"
    ${Else}
      StrCpy $PulisciDatiUtente "0"
    ${EndIf}
  FunctionEnd
  UninstPage custom un.TalosDatiCrea un.TalosDatiLascia
!macroend

; La licenza: l'AGPL dà permessi, non è un contratto da accettare. Il pulsante è «Avanti», non «Accetto», e il testo in
; fondo lo dice (Modern UI 2, MUI_LICENSEPAGE_BUTTON / _TEXT_TOP / _TEXT_BOTTOM: definiti PRIMA della pagina, che electron-
; builder inserisce con la sua macro licensePage).
;
; ⛔ Owner 12/10/2026, «inglese di default e italiano solo se il sistema in cui gira è in italiano, come da regola»: NESSUN testo
; scritto qui in una lingua sola. Ogni frase è una `$(TalosXxx)`, definita più sotto in `customHeader` per l'inglese (la sorgente)
; e per l'italiano. La lingua la sceglie NSIS all'avvio da quella dell'interfaccia di Windows fra le lingue caricate
; (`package.json`, `nsis.installerLanguages`: la PRIMA, l'inglese, è quella di ripiego per ogni altro sistema), senza finestra di
; scelta (`displayLanguageSelector` resta spento). Una `$(…)` si può usare prima della sua `LangString`: Modern UI 2 fa lo stesso.
!define MUI_LICENSEPAGE_BUTTON "$(^NextBtn)"
!define MUI_LICENSEPAGE_TEXT_TOP "$(TalosLicenzaSopra)"
!define MUI_LICENSEPAGE_TEXT_BOTTOM "$(TalosLicenzaSotto)"
!define MUI_FINISHPAGE_RUN_TEXT "$(TalosAvviaTesto)"

!macro customWelcomePage
  ; Owner 11/10/2026: da aggiornamento («Riavvia ora», installer visibile) il benvenuto non serve, si va dritti alla barra
  ; (la licenza e la cartella le salta già electron-builder con la stessa macro, assistedInstaller.nsh).
  !insertmacro skipPageIfUpdated
  !define MUI_WELCOMEPAGE_TITLE "$(TalosBenvenutoTitolo)"
  !define MUI_WELCOMEPAGE_TEXT "$(TalosBenvenutoTesto)"
  !insertmacro MUI_PAGE_WELCOME
  ; La testata della pagina DOPO, cioè la licenza (electron-builder la inserisce subito dopo con licensePage): quella di
  ; serie dice «Accordo di licenza · Leggi le condizioni dell'accordo», ma l'AGPL non è un accordo da accettare (foto 28/09).
  !define MUI_PAGE_HEADER_TEXT "$(TalosLicenzaTitolo)"
  !define MUI_PAGE_HEADER_SUBTEXT "$(TalosLicenzaSottotitolo)"
  ; The license page in the Forge body, edge to edge. The rich edit (1000) already has the 080B11 background
  ; (MUI_LICENSEPAGE_BGCOLOR); its plain text would stay black, so the whole text gets F3F1EC with EM_SETCHARFORMAT
  ; (0x444, SCF_ALL 4): CHARFORMATW is 92 bytes, dwMask CFM_COLOR 0x40000000, dwEffects 0 (no CFE_AUTOCOLOR), crTextColor
  ; 0x00ECF1F3. The text is already loaded here: NSIS streams it in while it creates the page, before SHOW.
  Function TalosLicenzaForge
    !insertmacro TalosCorpoForge
    Push $0
    Push $1
    Push $2
    FindWindow $0 "#32770" "" $HWNDPARENT
    GetDlgItem $1 $0 1000
    System::Call '*(i 92, i 0x40000000, i 0, i 0, i 0, i 0x00ECF1F3, &v68) p.r2'
    SendMessage $1 0x444 4 $2
    System::Free $2
    ; No light raised frame (WS_EX_CLIENTEDGE 0x200, WS_BORDER 0x800000) and a dark scroll bar: the DarkMode_Explorer theme
    ; of Windows 10 1809+ (what Explorer gives its own dark scroll bars); SWP_FRAMECHANGED 0x37 redraws the frame.
    System::Call 'user32::GetWindowLong(p r1, i -20) i.r2'
    IntOp $2 $2 & 0xFFFFFDFF
    System::Call 'user32::SetWindowLong(p r1, i -20, i r2)'
    System::Call 'user32::GetWindowLong(p r1, i -16) i.r2'
    IntOp $2 $2 & 0xFF7FFFFF
    System::Call 'user32::SetWindowLong(p r1, i -16, i r2)'
    System::Call 'UXTHEME::SetWindowTheme(p r1, w "DarkMode_Explorer", p 0)'
    System::Call 'user32::SetWindowPos(p r1, p 0, i 0, i 0, i 0, i 0, i 0x37)'
    Pop $2
    Pop $1
    Pop $0
  FunctionEnd
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW TalosLicenzaForge
!macroend

; Solo per l'utente corrente, sempre (per-user installs): in modalità assistita electron-builder mostrerebbe la pagina «per
; me / per tutti» (multiUserUi.nsh, PAGE_INSTALL_MODE); il suo gancio customInstallMode la salta forzando l'utente corrente.
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

; Il titolo della pagina d'installazione (page-specific di Modern UI 2: va definito subito prima di MUI_PAGE_INSTFILES, ed è
; qui che assistedInstaller.nsh inserisce customPageAfterChangeDir).
!macro customPageAfterChangeDir
  !define MUI_PAGE_HEADER_TEXT "$(TalosInstallazioneTitolo)"
  !define MUI_PAGE_HEADER_SUBTEXT "$(TalosInstallazioneSottotitolo)"
  ; The install page in the Forge colors, as in the approved mock-up (.nsis .dx): body 080B11 edge to edge, text F3F1EC,
  ; bar C98B32. Handles are found the way Modern UI 2 finds them (Pages/InstallFiles.nsh:101-105: page "#32770", status
  ; text 1006, bar 1004), because $mui.InstFilesPage.* are declared only later, inside MUI_PAGE_INSTFILES. SetCtlColors on
  ; the page itself paints its body (NSIS answers WM_CTLCOLORDLG with the brush), on 1006 the status line. The details
  ; list (1016) never shows (common.nsh: ShowInstDetails nevershow); its colors are MUI_INSTFILESPAGE_COLORS anyway.
  Function TalosBarraForge
    !insertmacro TalosCorpoForge
    !insertmacro TalosBarraForgeColori
  FunctionEnd
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW TalosBarraForge
!macroend

; Owner 11/10/2026: da aggiornamento la pagina finale non aspetta un clic. TALOS si riapre da solo e l'installer si chiude.
; Dalla prima installazione resta com'era: «Avvia TALOS» e Fine. La forma è quella del finale di electron-builder
; (assistedInstaller.nsh, `StartApp` con `--updated`), che si rifà qui perché `customFinishPage` lo sostituisce intero. Il template
; riapre l'app da solo SOLO in silenzio (installSection.nsh:105-109): con l'installer visibile senza questa pagina non si
; riaprirebbe niente.
!macro customFinishPage
  Function TalosAvvia
    ${if} ${isUpdated}
      StrCpy $1 "--updated"
    ${else}
      StrCpy $1 ""
    ${endif}
    ${StdUtils.ExecShellAsUser} $0 "$launchLink" "open" "$1"
  FunctionEnd
  Function TalosFineSeAggiorna
    ${if} ${isUpdated}
      Call TalosAvvia
      Abort
    ${endif}
  FunctionEnd
  !define MUI_FINISHPAGE_RUN
  !define MUI_FINISHPAGE_RUN_FUNCTION "TalosAvvia"
  !define MUI_PAGE_CUSTOMFUNCTION_PRE TalosFineSeAggiorna
  !insertmacro MUI_PAGE_FINISH
!macroend

; I testi, in inglese e in italiano. `customHeader` è il primo gancio DOPO `addLangs` (installer.nsi:43-47 di app-builder-lib
; 26.16.1): solo da lì in poi esistono ${LANG_ENGLISH} e ${LANG_ITALIAN}. Stessa frase, stessi ritorni a capo, nelle due lingue.
!macro customHeader
  BrandingText "TALOS"

  LangString TalosLicenzaSopra ${LANG_ENGLISH} "The TALOS license: a short summary first, then the text that counts."
  LangString TalosLicenzaSopra ${LANG_ITALIAN} "La licenza di TALOS: in testa un riassunto in italiano, sotto il testo che fa fede."
  LangString TalosLicenzaSotto ${LANG_ENGLISH} "TALOS is free software: this license gives you permissions and does not ask you to accept anything to use it. Press Next to continue."
  LangString TalosLicenzaSotto ${LANG_ITALIAN} "TALOS è software libero: questa licenza ti dà dei permessi e non ti chiede di accettare niente per usarlo. Premi Avanti per continuare."
  LangString TalosAvviaTesto ${LANG_ENGLISH} "Launch TALOS"
  LangString TalosAvviaTesto ${LANG_ITALIAN} "Avvia TALOS"
  LangString TalosBenvenutoTitolo ${LANG_ENGLISH} "Install TALOS"
  LangString TalosBenvenutoTitolo ${LANG_ITALIAN} "Installa TALOS"
  LangString TalosBenvenutoTesto ${LANG_ENGLISH} "TALOS installs for your account only: it needs no administrator rights, and it takes a few seconds.$\r$\n$\r$\nOn first launch the app itself welcomes you.$\r$\n$\r$\nPress Next to continue."
  LangString TalosBenvenutoTesto ${LANG_ITALIAN} "TALOS si installa solo per il tuo account: non servono permessi di amministratore, e ci vogliono pochi secondi.$\r$\n$\r$\nAl primo avvio ti accoglie la app stessa.$\r$\n$\r$\nPremi Avanti per continuare."
  LangString TalosLicenzaTitolo ${LANG_ENGLISH} "TALOS license"
  LangString TalosLicenzaTitolo ${LANG_ITALIAN} "Licenza di TALOS"
  LangString TalosLicenzaSottotitolo ${LANG_ENGLISH} "Free software: what you can do and what it asks of you."
  LangString TalosLicenzaSottotitolo ${LANG_ITALIAN} "Software libero: che cosa puoi fare e che cosa ti chiede."
  LangString TalosInstallazioneTitolo ${LANG_ENGLISH} "Installing TALOS"
  LangString TalosInstallazioneTitolo ${LANG_ITALIAN} "Installazione di TALOS"
  LangString TalosInstallazioneSottotitolo ${LANG_ENGLISH} "Getting your workspace ready."
  LangString TalosInstallazioneSottotitolo ${LANG_ITALIAN} "Prepariamo il tuo spazio di lavoro."
  LangString TalosDomandaDati ${LANG_ENGLISH} "Deleting removes the keys and sign-ins TALOS saved in Windows Credential Manager (providers, search, ChatGPT, remote access): only empty placeholders stay, with no secrets. It also removes the data folder %APPDATA%\TALOS (chats, settings), with the internal browser cache in %LOCALAPPDATA%\TALOS. It cannot be undone. The files in your projects are never touched."
  LangString TalosDomandaDati ${LANG_ITALIAN} "Eliminando si cancellano le chiavi e gli accessi salvati da TALOS in Gestione credenziali di Windows (fornitori, ricerca, ChatGPT, accesso remoto): restano solo segnaposto vuoti, senza segreti. Si cancella anche la cartella dati %APPDATA%\TALOS (chat, impostazioni), con la cache del browser interno in %LOCALAPPDATA%\TALOS. Non si può annullare. I file nei tuoi progetti non vengono mai toccati."
  LangString TalosDisBenvenutoTesto ${LANG_ENGLISH} "This program will guide you through removing TALOS from your account.$\r$\n$\r$\nBefore you continue, close TALOS if it is open.$\r$\n$\r$\nPress Next to continue."
  LangString TalosDisBenvenutoTesto ${LANG_ITALIAN} "Questo programma ti guiderà nella rimozione di TALOS dal tuo account.$\r$\n$\r$\nPrima di continuare, chiudi TALOS se è aperto.$\r$\n$\r$\nPremi Avanti per continuare."
  LangString TalosDatiTitolo ${LANG_ENGLISH} "Your data"
  LangString TalosDatiTitolo ${LANG_ITALIAN} "I tuoi dati"
  LangString TalosDatiSottotitolo ${LANG_ENGLISH} "Choose whether to keep them."
  LangString TalosDatiSottotitolo ${LANG_ITALIAN} "Scegli se tenerli."
  LangString TalosDatiDomanda ${LANG_ENGLISH} "What should happen to your TALOS data?"
  LangString TalosDatiDomanda ${LANG_ITALIAN} "Che cosa fare dei tuoi dati di TALOS?"
  LangString TalosDatiTieni ${LANG_ENGLISH} "Keep my data (chats, settings and keys)"
  LangString TalosDatiTieni ${LANG_ITALIAN} "Tieni i miei dati (chat, impostazioni e chiavi)"
  LangString TalosDatiTieniDettaglio ${LANG_ENGLISH} "If you install TALOS again, you find everything as it was."
  LangString TalosDatiTieniDettaglio ${LANG_ITALIAN} "Se reinstalli TALOS ritrovi tutto com'era."
  LangString TalosDatiElimina ${LANG_ENGLISH} "Delete my data too"
  LangString TalosDatiElimina ${LANG_ITALIAN} "Elimina anche i miei dati"
  LangString TalosPuliziaFallita ${LANG_ENGLISH} "Cleaning the user data failed (code $R9).$\n$\nYour data folder was NOT deleted, and some keys or sign-ins TALOS saved in Windows Credential Manager may still be there. You can retry the uninstall or remove them by hand:$\n- Windows Credential Manager: entries whose name contains «talos-» and ends with «-desktop»$\n- folder %APPDATA%\TALOS"
  LangString TalosPuliziaFallita ${LANG_ITALIAN} "La pulizia dei dati utente non è riuscita (codice $R9).$\n$\nLa cartella dei dati NON è stata cancellata, e in Gestione credenziali di Windows può essere rimasta qualche chiave o qualche accesso salvato da TALOS. Puoi ritentare la disinstallazione o rimuovere tutto a mano:$\n- Gestione credenziali di Windows: voci il cui nome contiene «talos-» e finisce con «-desktop»$\n- cartella %APPDATA%\TALOS"
!macroend

!macro customInit
  ; L'installazione silenziosa mantiene il comportamento NSIS upstream.
  SetShellVarContext current
!macroend

/*
 * ⛔⛔ (16/09/2026) — LA DOMANDA ALLA DISINSTALLAZIONE: «eliminare anche i dati utente e le
 * chiavi provider?» DEFAULT: MANTENERE. Due fatti misurati sui template dell'electron-builder
 * 26.16.1 installato (desktop/node_modules/app-builder-lib/templates/nsis/) hanno deciso la forma:
 *
 * 1. UNA PAGINA nsDialogs NON È POSSIBILE: in one-click l'uninstaller si mette in silent DA SOLO
 *    dopo un solo MessageBox di conferma (uninstaller.nsh, un.onInit: MB_OKCANCEL + SetSilent
 *    silent) — le pagine custom non girano mai in silent (Manuale NSIS, cap. 4), quindi una
 *    UninstPage custom non comparirebbe MAI, nemmeno nell'interattiva. L'unica domanda possibile
 *    è un MessageBox in customUnInit.
 * 2. IL GUARD NON PUÒ ESSERE ${Silent}: all'altezza di customUnInit, che corre IN FONDO a
 *    un.onInit, SetSilent silent è già stato chiamato anche per l'utente interattivo — ${Silent}
 *    lì è sempre vero. Il segnale vero è la RIGA DI COMANDO ($CMDLINE): l'upgrade esegue il
 *    vecchio uninstaller con «/S --updated /KEEP_APP_DATA» (installUtil.nsh), l'utente che
 *    disinstalla a mano non passa nessuno dei due. Si chiede SOLO se entrambi assenti; per
 *    ribadire la scelta, customUnInstall la ricontrolla (cintura e bretelle).
 *
 * Il default resta «mantieni» in OGNI caso silenzioso: upgrade, CI (ci-smoke.ps1 disinstalla
 * con /S a ogni rilascio) e ogni invocazione /S manuale non vedono la domanda e non perdono dati.
 *
 * ⛔ F7-2 (27/09/2026): l'installer è ora ASSISTITO. Il punto 1 qui sopra descriveva il one-click: in modalità assistita
 * un.onInit non si mette in silenzioso da solo e il disinstallatore ha le sue pagine (benvenuto, avanzamento, fine). La
 * domanda resta un MessageBox in customUnInit, prima delle pagine, e la guardia sulla riga di comando (--updated, /S) resta
 * quella giusta per le stesse ragioni del punto 2.
 *
 * ⛔ Giro 4 Forge (19/12/2026): la domanda non è più un MessageBox di sistema ma la NOSTRA pagina scura dopo il benvenuto
 * (un.TalosDatiCrea in customUnWelcomePage), con «Tieni i miei dati» scelto di serie. Le pagine non girano mai in silenzioso,
 * quindi /S e --updated tengono i dati; customUnInit mette solo «0» e customUnInstall ricontrolla la riga di comando.
 */
; ⛔ La Var vive SOLO nel compilato che la usa (16/09/2026, cura della release 0.1.12 bruciata).
; Le macro Un qui sotto si espandono SOLO nello stub disinstallatore: installer.nsi include
; uninstaller.nsh solo con BUILD_UNINSTALLER definito, e app-builder-lib 26.16.1 definisce quel
; simbolo per lo stub (NsisTarget.js:364) e lo cancella per il compilato principale (:390).
; Nel compilato principale la macro non si espande mai, quindi una Var globale sarebbe
; «dichiarata e mai usata»: makensis warning 6001, e l'electron-builder tratta OGNI warning
; makensis come errore — la build della 0.1.12 è morta proprio lì.
!ifdef BUILD_UNINSTALLER
Var PulisciDatiUtente
Var TalosDatiTieni
Var TalosDatiElimina
!endif

!macro customUnInit
  ; Giro 4 (19/12/2026): the question is no longer a system dialog here but our page un.TalosDatiCrea (customUnWelcomePage),
  ; after the welcome. Here only the safe default: keep. Pages never run when silent, so /S and --updated keep the data.
  StrCpy $PulisciDatiUtente "0"
!macroend

!macro customUnInstall
  ; ⛔ Doppia guardia anti-upgrade (vedi il racconto sopra): solo una disinstallazione INTERATTIVA
  ; con risposta «Sì» arriva alla pulizia. customUnInstall corre PRIMA della cancellazione dei
  ; file (uninstaller.nsh, sezione un.Uninstall, verificato su 26.16.1): i file dell'app che la
  ; routine usa ($INSTDIR\resources\harness-ui\src\pulizia-dati.mjs) sono ancora al loro posto.
  ${GetParameters} $R0
  ${GetOptions} $R0 "--updated" $R1
  ${If} ${Errors}
    ; ⛔ Owner, 24/09/2026: la radice dei temporanei (%LOCALAPPDATA%\TALOS\cache\scratch, o quella scelta dal guscio)
    ; si toglie a OGNI disinstallazione, interattiva o /S, FUORI dalla scelta sui dati; non all'aggiornamento
    ; (--updated), che non è una disinstallazione. La toglie il guscio con Node e non RMDir /r: il myDelete di NSIS
    ; (Source/exehead/util.c) scende anche nelle giunzioni. Un fallimento qui non ferma la disinstallazione.
    ExecWait '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --talos-pulizia-scratch' $R8
    ClearErrors
    ${GetOptions} $R0 "/S" $R1
    ${If} ${Errors}
    ${AndIf} $PulisciDatiUtente == "1"
      ; La routine gira DENTRO l'eseguibile installato e porta via SOLO il namespace `-desktop`
      ; del portachiavi (le chiavi che l'app installata ha scritto). Il resto — %APPDATA%\TALOS —
      ; lo cancella QUI, solo se la routine esce 0: un fallimento onesto non si nasconde, si
      ; dice e i dati restano intatti (rimovibili a mano o ritentando la disinstallazione).
      ExecWait '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --talos-pulizia-dati' $R9
      ${If} $R9 == 0
        ; Stessi tre bersagli del blocco delete-app-data di uninstaller.nsh (nome di
        ; installazione, nome di prodotto, nome di pacchetto): app.setName('TALOS') mette tutto
        ; in %APPDATA%\TALOS, ma coprire i tre nomi non costa niente e non lascia residui.
        RMDir /r "$APPDATA\${APP_FILENAME}"
        !ifdef APP_PRODUCT_FILENAME
          RMDir /r "$APPDATA\${APP_PRODUCT_FILENAME}"
        !endif
        RMDir /r "$APPDATA\${APP_PACKAGE_NAME}"
        ; Owner, 24/09/2026: la sessione di Chromium (cache, localStorage, cookie) vive ora in %LOCALAPPDATA%\TALOS\browser
        ; (desktop/profile.mjs): fa parte dei dati, quindi va via con il «Sì». Poi le cartelle sopra, SOLO se vuote.
        RMDir /r "$LOCALAPPDATA\${APP_FILENAME}\browser"
        RMDir "$LOCALAPPDATA\${APP_FILENAME}\cache"
        RMDir "$LOCALAPPDATA\${APP_FILENAME}"
      ${Else}
        MessageBox MB_OK|MB_ICONSTOP|MB_TOPMOST "$(TalosPuliziaFallita)"
      ${EndIf}
    ${EndIf}
  ${EndIf}
!macroend
