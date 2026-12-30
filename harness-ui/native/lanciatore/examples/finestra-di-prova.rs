//! La finestra di prova di «Risparmia le finestre» (owner 19/12/2026, riga 155; cura di sicurezza del 19/12/2026). Mai in primo
//! piano: WS_EX_NOACTIVATE, mostrata con SW_SHOWNOACTIVATE (o SW_SHOWMINNOACTIVE) e messa in fondo alla pila (HWND_BOTTOM,
//! SWP_NOACTIVATE): dietro a tutte le altre finestre. Vive finché qualcuno la chiude, al massimo `argv[1]` secondi (60 se manca): una
//! prova caduta non la lascia accesa per sempre.
//! `argv[2]`, il modo:
//! - `vera`: 300x200 sullo schermo, aperta (una finestra VERA);
//! - `piccola`: 1x1 fuori schermo; `fuori`: 300x200 fuori schermo; `bordo`: 300x200 con solo 50 pixel dentro l'area di lavoro;
//! - `minuscola`: 150x60 sullo schermo; `minimizzata`: come `vera`, ma minimizzata;
//! - `trasparente`: alfa 0; `colorkey`: col colore chiave (LWA_COLORKEY); `regione`: regione vuota (SetWindowRgn);
//! - `attrezzi`: WS_EX_TOOLWINDOW; `velata`: DWMWA_CLOAK; `sparisce`: come `vera`, nascosta dopo 2 s;
//! - `senza`: nessuna finestra; `tardi`: come `vera`, coi figli dopo 2 s in modo `senza`; `tardi-vera`: coi figli dopo 2 s in modo `vera`.
//! `argv[3..]`: eseguibili da far partire come figli (modo `senza`, o i due `tardi`), con gli stessi secondi.
#![cfg_attr(windows, windows_subsystem = "windows")]

#[cfg(windows)]
fn main() {
    use core::ffi::c_void;
    use core::ptr::null_mut;
    use windows_sys::Win32::Foundation::{HWND, RECT};
    use windows_sys::Win32::System::LibraryLoader::{GetProcAddress, LoadLibraryW};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        CreateWindowExW, DispatchMessageW, PeekMessageW, SetLayeredWindowAttributes, SetWindowPos, ShowWindow, SystemParametersInfoW,
        HWND_BOTTOM, LWA_ALPHA, LWA_COLORKEY, MSG, PM_REMOVE, SPI_GETWORKAREA, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SW_HIDE,
        SW_SHOWMINNOACTIVE, SW_SHOWNOACTIVATE, WS_CAPTION, WS_EX_LAYERED, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_OVERLAPPED,
    };
    let argomenti: Vec<String> = std::env::args().collect();
    let secondi: u64 = argomenti.get(1).and_then(|s| s.parse().ok()).unwrap_or(60);
    let modo = argomenti.get(2).cloned().unwrap_or_else(|| "vera".into());
    let figli: Vec<String> = argomenti.iter().skip(3).cloned().collect();
    let (attesa, modo_figli) = match modo.as_str() {
        "tardi" => (2_000, "senza"),
        "tardi-vera" => (2_000, "vera"),
        _ => (0, "senza"),
    };
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(attesa));
        for p in figli {
            let _ = std::process::Command::new(p).args([secondi.to_string().as_str(), modo_figli]).spawn();
        }
    });
    let w = |s: &str| s.encode_utf16().chain(Some(0)).collect::<Vec<u16>>();
    let (classe, titolo) = (w("STATIC"), w("talos-finestra-di-prova"));
    // le API fuori da WindowsAndMessaging si aprono a mano (niente feature nuove per la crate)
    let funzione = |dll: &str, nome: &str| unsafe {
        let m = LoadLibraryW(w(dll).as_ptr());
        let n: Vec<u8> = nome.bytes().chain(Some(0)).collect();
        if m.is_null() {
            None
        } else {
            GetProcAddress(m, n.as_ptr())
        }
    };
    unsafe {
        let mut lavoro = core::mem::zeroed::<RECT>();
        SystemParametersInfoW(SPI_GETWORKAREA, 0, &mut lavoro as *mut RECT as *mut c_void, 0);
        let (x, y, larga, alta, mostra) = match modo.as_str() {
            "piccola" => (-3000, -3000, 1, 1, SW_SHOWNOACTIVATE),
            "fuori" => (-3000, -3000, 300, 200, SW_SHOWNOACTIVATE),
            // solo 50 pixel dentro, a destra dell'area di lavoro principale (o a sinistra, se a destra c'è un altro monitor)
            "bordo" => {
                type DaRett = unsafe extern "system" fn(*const RECT, u32) -> *mut c_void;
                let fuori_destra = RECT { left: lavoro.right, top: lavoro.top + 100, right: lavoro.right + 250, bottom: lavoro.top + 300 };
                let libero = match funzione("user32.dll", "MonitorFromRect") {
                    Some(f) => core::mem::transmute::<_, DaRett>(f)(&fuori_destra, 0).is_null(),
                    None => true,
                };
                let x = if libero { lavoro.right - 50 } else { lavoro.left - 250 };
                (x, lavoro.top + 100, 300, 200, SW_SHOWNOACTIVATE)
            }
            "minuscola" => (lavoro.left + 100, lavoro.top + 100, 150, 60, SW_SHOWNOACTIVATE),
            "minimizzata" => (lavoro.left + 100, lavoro.top + 100, 300, 200, SW_SHOWMINNOACTIVE),
            _ => (lavoro.left + 100, lavoro.top + 100, 300, 200, SW_SHOWNOACTIVATE),
        };
        let strato = if modo == "trasparente" || modo == "colorkey" { WS_EX_LAYERED } else { 0 };
        let attrezzi = if modo == "attrezzi" { WS_EX_TOOLWINDOW } else { 0 };
        let mut h: HWND = null_mut();
        if modo != "senza" {
            h = CreateWindowExW(
                WS_EX_NOACTIVATE | strato | attrezzi,
                classe.as_ptr(),
                titolo.as_ptr(),
                WS_OVERLAPPED | WS_CAPTION,
                x,
                y,
                larga,
                alta,
                null_mut(),
                null_mut(),
                null_mut(),
                null_mut(),
            );
            if h.is_null() {
                std::process::exit(3);
            }
            match modo.as_str() {
                "trasparente" => {
                    SetLayeredWindowAttributes(h, 0, 0, LWA_ALPHA);
                }
                // conta che Windows dica LWA_COLORKEY senza LWA_ALPHA: è questo che il lanciatore rifiuta
                "colorkey" => {
                    SetLayeredWindowAttributes(h, 0, 255, LWA_COLORKEY);
                }
                "regione" => {
                    type Crea = unsafe extern "system" fn(i32, i32, i32, i32) -> *mut c_void;
                    type Metti = unsafe extern "system" fn(HWND, *mut c_void, i32) -> i32;
                    match (funzione("gdi32.dll", "CreateRectRgn"), funzione("user32.dll", "SetWindowRgn")) {
                        (Some(c), Some(m)) => {
                            let r = core::mem::transmute::<_, Crea>(c)(0, 0, 0, 0);
                            if core::mem::transmute::<_, Metti>(m)(h, r, 0) == 0 {
                                std::process::exit(4);
                            }
                        }
                        _ => std::process::exit(4),
                    }
                }
                "velata" => {
                    type Metti = unsafe extern "system" fn(HWND, u32, *const c_void, u32) -> i32;
                    let si: i32 = 1;
                    let fatto = match funzione("dwmapi.dll", "DwmSetWindowAttribute") {
                        Some(f) => core::mem::transmute::<_, Metti>(f)(h, 13, &si as *const i32 as *const c_void, 4) == 0, // DWMWA_CLOAK
                        None => false,
                    };
                    if !fatto {
                        std::process::exit(5); // senza DWM la finestra non si vela: la prova lo vede (processo uscito) e salta
                    }
                }
                _ => {}
            }
            // due volte: la prima può prendere il modo della STARTUPINFO di chi ci ha lanciato (nascosta)
            ShowWindow(h, mostra);
            ShowWindow(h, mostra);
            SetWindowPos(h, HWND_BOTTOM, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
        }
        // i messaggi si leggono: una finestra che non risponde per 5 s Windows la sostituisce con un «fantasma» di un altro processo
        let partenza = std::time::Instant::now();
        let fine = partenza + std::time::Duration::from_secs(secondi);
        let mut nascosta = false;
        let mut m = core::mem::zeroed::<MSG>();
        while std::time::Instant::now() < fine {
            while PeekMessageW(&mut m, null_mut(), 0, 0, PM_REMOVE) != 0 {
                DispatchMessageW(&m);
            }
            if modo == "sparisce" && !nascosta && partenza.elapsed() >= std::time::Duration::from_millis(2_000) {
                ShowWindow(h, SW_HIDE);
                nascosta = true;
            }
            std::thread::sleep(std::time::Duration::from_millis(50));
        }
    }
}

#[cfg(not(windows))]
fn main() {}
