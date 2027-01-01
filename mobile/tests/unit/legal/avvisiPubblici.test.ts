import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { TALOS_NATIVE_COMPONENTS } from '@/lib/legal/nativeComponents'
import androidLicenses from '@/generated/androidLicenses.json'
import fonti from '../../../scripts/licenze-native/fonti.json'

/**
 * ⛔ 30/12/2026 — THIRD_PARTY_NOTICES.md named the voice library (SentencePiece, Pocket TTS, libsamplerate) while the legal notices
 * inside the app did not, and one of them even said «no SentencePiece code included». What the public file lists for the phone must
 * be in the app too: same component, same version, same licence.
 */
const RADICE = path.resolve(process.cwd(), '..')
const leggi = (percorso: string) => readFileSync(path.join(RADICE, percorso), 'utf8').replace(/\r\n?/gu, '\n')

/** Entries whose public name is a file or a shorter name: the component that carries them in the app. */
const NELL_APP: Readonly<Record<string, string>> = Object.freeze({
    'speech_embedding': 'Google speech_embedding — melspectrogram ed embedding',
    'melspectrogram.onnx': 'Google speech_embedding — melspectrogram ed embedding',
    'talos.onnx': 'Classificatore della parola «TALOS»',
    'libadb.so': 'Android Debug Bridge (android-tools)',
    'libc++_shared.so': 'LLVM libc++ / OpenMP',
    'libprotobuf.so': 'Protocol Buffers',
    'libzstd.so': 'Zstandard',
    'libbrotlienc.so': 'Brotli',
    'liblz4.so': 'LZ4',
})
/** Named in the public file, but not shipped: only a design credit. */
const NON_NELL_APK: Readonly<Record<string, string>> = Object.freeze({
    openWakeWord: 'only its design is followed: none of its models or files is in the APK',
})
const LICENZE: ReadonlyArray<readonly [RegExp, string]> = [
    [/Affero.*v3\.0 only/u, 'AGPL-3.0-only'],
    [/^Apache License 2\.0 with LLVM Exception/u, 'Apache-2.0 WITH LLVM-exception'],
    [/^Apache License 2\.0/u, 'Apache-2.0'],
    [/^MIT License/u, 'MIT'],
    [/^BSD 3-Clause/u, 'BSD-3-Clause'],
    [/^BSD 2-Clause/u, 'BSD-2-Clause'],
]

/** The libraries llama.cpp `common` compiles in, by CMake target: name in the notices, and where its version is written. */
const LLAMA = 'mobile/third_party/llama.cpp'
const DENTRO_LLAMA: Readonly<Record<string, { nome: string, file: string, versione: RegExp }>> = Object.freeze({
    'vendor::nlohmann': {
        nome: 'nlohmann/json', file: 'vendor/nlohmann/json.hpp',
        versione: /NLOHMANN_JSON_VERSION_MAJOR (\d+)[^\n]*\n#define NLOHMANN_JSON_VERSION_MINOR (\d+)[^\n]*\n#define NLOHMANN_JSON_VERSION_PATCH (\d+)/u,
    },
    'cpp-httplib': { nome: 'cpp-httplib', file: 'vendor/cpp-httplib/httplib.h', versione: /CPPHTTPLIB_VERSION "([\d.]+)"/u },
})

interface Avviso { nome: string, versione: string | null, licenza: string | null }

/** The entries of the phone part: a line «  name [version] — author» followed by its licence line. The fonts are files of the page. */
function avvisiDelTelefono(testo: string): Avviso[] {
    const inizio = testo.indexOf('THIRD-PARTY COMPONENTS SHIPPED INSIDE THE APK')
    const fine = testo.indexOf('── Fonts ')
    if (inizio < 0 || fine < inizio) throw new Error('THIRD_PARTY_NOTICES.md: the phone part is not where it was')
    const righe = testo.slice(inizio, fine).split('\n')
    return righe.flatMap((riga, i) => {
        const voce = /^ {2}(\S.*?)(?: (\d[\w.]*))? — \S/u.exec(riga)
        if (!voce || righe[i - 1]?.trim()) return []
        const sotto = (righe[i + 1] ?? '').trim()
        return [{ nome: voce[1], versione: voce[2] ?? null, licenza: LICENZE.find(([forma]) => forma.test(sotto))?.[1] ?? null }]
    })
}

/** What is wrong in the app about one public entry, or null. */
function manca(avviso: Avviso): string | null {
    if (NON_NELL_APK[avviso.nome]) return null
    if (avviso.nome.includes(':')) {
        const libreria = (androidLicenses.libraries as Array<{ uniqueId: string, artifactVersion: string, licenses?: string[] }>)
            .find((l) => l.uniqueId === avviso.nome)
        if (!libreria) return `${avviso.nome}: not in the app`
        if (libreria.artifactVersion !== avviso.versione) return `${avviso.nome}: ${avviso.versione} in public, ${libreria.artifactVersion} in the app`
        return avviso.licenza && libreria.licenses?.includes(avviso.licenza) ? null : `${avviso.nome}: another licence`
    }
    const nome = NELL_APP[avviso.nome] ?? avviso.nome
    const voce = TALOS_NATIVE_COMPONENTS.find((c) => c.name === nome)
    if (!voce) return `${avviso.nome}: not in the app`
    if (avviso.versione && voce.version !== avviso.versione) return `${avviso.nome}: ${avviso.versione} in public, ${voce.version} in the app`
    return voce.license === avviso.licenza ? null : `${avviso.nome}: ${avviso.licenza} in public, ${voce.license} in the app`
}

describe('the public third-party notices and the legal notices inside the app', () => {
    const avvisi = avvisiDelTelefono(leggi('THIRD_PARTY_NOTICES.md'))

    it('LIC-PUB-01 every phone component of THIRD_PARTY_NOTICES.md is in the app, with the same version and licence', () => {
        // the reader really reads the file: these are entries of every group
        expect(avvisi.map((a) => a.nome)).toEqual(expect.arrayContaining(
            ['speech_embedding', 'talos.onnx', 'libadb.so', 'org.unifiedpush.android:connector', 'SentencePiece', 'Pocket TTS', 'libsamplerate']))
        expect(avvisi.map(manca).filter(Boolean)).toEqual([])
    })

    it('LIC-PUB-02 the exceptions do not rot: each one is still named in the public file', () => {
        const nomi = new Set(avvisi.map((a) => a.nome))
        expect([...Object.keys(NELL_APP), ...Object.keys(NON_NELL_APK)].filter((nome) => !nomi.has(nome))).toEqual([])
    })

    it('LIC-PUB-03 what the voice library compiles from source is in the app at the version of the commit fixed in CMake', () => {
        const cmake = leggi('mobile/android/pocket-tts-runtime/src/main/cpp/CMakeLists.txt')
        const origine = leggi('mobile/android/pocket-tts-runtime/UPSTREAM.md')
        const compilati = [...cmake.matchAll(/GIT_REPOSITORY https:\/\/github\.com\/(\S+?)\.git\s+GIT_TAG ([0-9a-f]{40})/gu)]
        expect(compilati.length).toBe(cmake.match(/FetchContent_Declare\(/gu)?.length)
        const storti = compilati.flatMap(([, progetto, commit]) => {
            const versione = new RegExp(`\`${progetto}\` v(\\S+), commit\\s+\`${commit}\``, 'u').exec(origine)?.[1]
            const voce = TALOS_NATIVE_COMPONENTS.find((c) => c.source === `https://github.com/${progetto}`)
            return versione && voce?.version === versione ? [] : [`${progetto}: ${versione ?? 'not in UPSTREAM.md'} built, ${voce?.version ?? 'nothing'} in the app`]
        })
        expect(storti).toEqual([])
    })

    it('LIC-PUB-04 llama.cpp common is compiled in: its libraries are in the public file and in the app, with the text of the submodule', () => {
        expect(leggi('mobile/android/app/src/main/cpp/CMakeLists.txt')).toMatch(/^set\(LLAMA_BUILD_COMMON ON /mu)
        const testi = fonti.componenti as unknown as Record<string, Array<{ git?: { repo: string } }>>
        const storti = Object.values(DENTRO_LLAMA).flatMap(({ nome }) => [
            avvisi.some((a) => a.nome === nome) ? '' : `${nome}: not in the public file`,
            TALOS_NATIVE_COMPONENTS.some((c) => c.name === nome) ? '' : `${nome}: not in the app`,
            testi[nome]?.[0]?.git?.repo === 'third_party/llama.cpp' ? '' : `${nome}: its text is not the one of the submodule`,
        ].filter(Boolean))
        expect(storti).toEqual([])
    })

    // needs the submodule: a worktree without it says «skipped», it does not pass
    it.skipIf(!existsSync(path.join(RADICE, LLAMA, 'common/CMakeLists.txt')))('LIC-PUB-05 the submodule links only these libraries, at these versions', () => {
        const collegate = [...leggi(`${LLAMA}/common/CMakeLists.txt`).matchAll(/^target_link_libraries\s*\(\$\{TARGET\} (?:PUBLIC|PRIVATE)\s+([^)$]+)\)/gmu)]
            .flatMap(([, nomi]) => nomi.trim().split(/\s+/u))
            .filter((nome) => !['llama-common-base', 'llama', 'Threads::Threads'].includes(nome))
        // subprocess.h is linked as a header, but its code is behind LLAMA_SUBPROCESS, off on Android
        expect(leggi(`${LLAMA}/CMakeLists.txt`)).toMatch(/OR ANDROID\s[^)]*\)\s+set\(LLAMA_SUBPROCESS_DEFAULT OFF\)/u)
        expect(leggi(`${LLAMA}/CMakeLists.txt`)).toMatch(/^option\(LLAMA_LLGUIDANCE .* OFF\)/mu)
        expect(collegate.filter((nome) => nome !== 'vendor::sheredom').sort()).toEqual(Object.keys(DENTRO_LLAMA).sort())
        const storti = Object.values(DENTRO_LLAMA).flatMap(({ nome, file, versione }) => {
            const dentro = versione.exec(leggi(`${LLAMA}/${file}`))?.slice(1).join('.')
            const voce = TALOS_NATIVE_COMPONENTS.find((c) => c.name === nome)
            return dentro && voce?.version === dentro ? [] : [`${nome}: ${dentro ?? 'unknown'} in the submodule, ${voce?.version ?? 'nothing'} in the app`]
        })
        expect(storti).toEqual([])
    })
})
