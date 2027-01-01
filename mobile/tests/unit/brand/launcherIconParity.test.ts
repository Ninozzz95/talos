import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { makeLight } from '@/assets/intro/light.js'
import { frames, pose } from '@/assets/intro/player.js'
import finalFrame from '@/assets/talosBootFinalFrame.json'

const PRESETS = [
    'forge',
    'paper',
    'terminal',
    'aurora',
    'glacier',
    'ember',
    'atlas',
    'noir',
    'signal',
    'violet',
    'claudius',
    'basicus',
    'telemetry',
    'calm',
] as const

const RES = resolve(process.cwd(), 'android/app/src/main/res')
const TOOLS = resolve(process.cwd(), 'tools/android-assets')
const BOOT_SOURCE = readFileSync(
    resolve(process.cwd(), 'index.html'),
    'utf8',
)

function foreground(theme: string) {
    return readFileSync(resolve(RES, `drawable/ic_talos_fg_${theme}.xml`), 'utf8')
}

function adaptive(name: string) {
    return readFileSync(resolve(RES, `mipmap-anydpi-v26/${name}.xml`), 'utf8')
}

const INTRO = resolve(process.cwd(), 'src/assets/intro')
const SIZE = 560
const OPAQUE = 128
// The metal has thickness and a bevel, so its edge sits up to 4.2 px outside the flat mark.
const TOLERANCE_PX = 5

type Point = readonly [x: number, y: number]
type Stroke = readonly [x: number, y: number, halfWidth: number]

/** Points one unit apart along M/L/A data. A short arc (always sweep 0 here) goes through its middle. */
function along(path: string): Point[] {
    const corners: Point[] = []
    for (const [, command, values] of path.matchAll(/([MLA])([^MLA]*)/g)) {
        const numbers = values.trim().split(/\s+/).map(Number)
        const [x, y] = numbers.slice(-2)
        if (command === 'A') {
            const [fromX, fromY] = corners[corners.length - 1]
            const chord = Math.hypot(x - fromX, y - fromY)
            const rise = (numbers[0] - Math.sqrt(numbers[0] ** 2 - chord ** 2 / 4)) / chord
            corners.push([(fromX + x) / 2 - (y - fromY) * rise, (fromY + y) / 2 + (x - fromX) * rise])
        }
        corners.push([x, y])
    }
    return corners.slice(1).flatMap(([x, y], i) => {
        const [fromX, fromY] = corners[i]
        const steps = Math.ceil(Math.hypot(x - fromX, y - fromY))
        return Array.from({ length: steps + 1 }, (_, step): Point => [
            fromX + (x - fromX) * step / steps,
            fromY + (y - fromY) * step / steps,
        ])
    })
}

/** The mark that gen_theme_icons.py draws, as strokes and discs in its own coordinates. */
function registeredMark() {
    const { hex, edges, branches, nodes, edgeStrokeWidth, nodeStrokeWidth } = finalFrame.mark
    const hub = nodes[1]
    const turn = (degrees: number, [x, y]: Point): Point => {
        const a = degrees * Math.PI / 180
        return [hub.cx + x * Math.cos(a) - y * Math.sin(a), hub.cy + x * Math.sin(a) + y * Math.cos(a)]
    }
    const discs: Stroke[] = [
        ...nodes.map(({ cx, cy, r }): Stroke => [cx, cy, r + nodeStrokeWidth / 2]),
        ...branches.map(({ rotation, node }): Stroke => [
            ...turn(rotation, [node.cx, node.cy]), node.r + nodeStrokeWidth / 2,
        ]),
    ]
    const conductors = [
        ...edges.flatMap(({ path }) => along(path)),
        ...branches.flatMap(({ rotation, edgePath }) => along(edgePath).map(p => turn(rotation, p))),
    ]
    return {
        nodes: discs,
        points: [
            ...along(hex.path).map(([x, y]): Stroke => [x, y, hex.strokeWidth / 2]),
            ...conductors.map(([x, y]): Stroke => [x, y, edgeStrokeWidth / 2]),
            ...discs,
        ],
    }
}

/** The camera of intro/light.js: pixel position and half width. Depth 0 is the plane of the mark. */
function project(matrix: number[], [x, y, halfWidth]: Stroke, depth = 0): Stroke {
    const right = x - 250
    const up = 250 - y
    const scale = 80 / 36 / (945 - matrix[2] * right - matrix[8] * depth) * SIZE
    return [
        SIZE / 2 + (matrix[0] * right + matrix[6] * depth) * scale,
        SIZE / 2 - up * scale,
        halfWidth * scale,
    ]
}

async function compareWithMetal(picture: Uint8Array, matrix: number[], points: Stroke[]) {
    const { data, info } = await sharp(picture).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    expect([info.width, info.height]).toEqual([SIZE, SIZE])
    const metal = (x: number, y: number) =>
        data[(Math.round(y) * SIZE + Math.round(x)) * info.channels + 3] >= OPAQUE

    const strokes = points.map(point => project(matrix, point))
    const missing = strokes.filter(([x, y, half]) => {
        if (!metal(x, y)) return true
        if (half < 20) return false
        // A node is a disc: its rim must be metal too, not just its centre.
        return Array.from({ length: 36 }, (_, i) => i * Math.PI / 18)
            .some(a => !metal(x + (half - 2) * Math.cos(a), y + (half - 2) * Math.sin(a)))
    })
    const stray: Point[] = []
    for (let y = 0; y < SIZE; y++) {
        for (let x = 0; x < SIZE; x++) {
            if (metal(x, y) && !strokes.some(([sx, sy, half]) =>
                (x - sx) ** 2 + (y - sy) ** 2 <= (half + TOLERANCE_PX) ** 2)) stray.push([x, y])
        }
    }
    return { missing: missing.slice(0, 5), stray: stray.slice(0, 5) }
}

/** Where the real light code puts its lenses at the end of the animation. */
function litLenses(matrix: number[]): Point[] {
    const lenses: Point[] = []
    const canvas = () => {
        const context = new Proxy({} as Record<string, unknown>, {
            get: (_, name) => (...args: number[]) => {
                if (name === 'setTransform') lenses.push([args[4], args[5]])
                return { addColorStop() {} }
            },
            set: () => true,
        })
        return { width: SIZE, height: SIZE, getContext: () => context } as unknown as HTMLCanvasElement
    }
    makeLight(canvas(), canvas())(1, matrix, { hex: '#FFFFFF', color: () => '#FFFFFF' })
    return lenses
}

describe('Android launcher mirrors the completed boot symbol', () => {
    it('LAUNCHER-SYMBOL-01 encodes only the rested hex and lit DAG in every theme', () => {
        for (const theme of PRESETS) {
            const xml = foreground(theme)

            expect(xml).toContain('android:viewportWidth="600"')
            expect(xml).toContain('android:viewportHeight="600"')
            expect(xml).toContain('android:strokeAlpha="0.18"')
            expect(xml.match(
                /android:fillColor="#(?!00000000)(?:[0-9a-f]{6}|[0-9a-f]{8})"/gi,
            )).toHaveLength(5)
            expect(xml).not.toContain(finalFrame.wordmark.path)
        }
    })

    it('LAUNCHER-SYMBOL-02 uses the centered symbol transform proven to fit the 48-66dp guidance', () => {
        const bounds = finalFrame.adaptive.visualBounds
        const viewport = Number(finalFrame.viewBox.split(' ')[2])
        const widthDp = (
            (bounds.right - bounds.left)
            * finalFrame.adaptive.scale
            * finalFrame.canvasDp
            / viewport
        )
        const heightDp = (
            (bounds.bottom - bounds.top)
            * finalFrame.adaptive.scale
            * finalFrame.canvasDp
            / viewport
        )
        expect(finalFrame.adaptive).toMatchObject({ content: 'mark-only' })
        expect(widthDp).toBeGreaterThanOrEqual(48)
        expect(heightDp).toBeGreaterThanOrEqual(48)
        expect(widthDp).toBeLessThanOrEqual(finalFrame.safeZoneDp)
        expect(heightDp).toBeLessThanOrEqual(finalFrame.safeZoneDp)

        for (const theme of PRESETS) {
            const xml = foreground(theme)

            expect(xml).toContain('android:scaleX="1"')
            expect(xml).toContain('android:scaleY="1"')
            expect(xml).toContain('android:pivotX="300"')
            expect(xml).toContain('android:pivotY="300"')
            expect(xml).toContain('android:translateX="50"')
            expect(xml).toContain('android:translateY="50"')
        }
    })

    it('LAUNCHER-SYMBOL-03 exposes the matching foreground as monochrome for every adaptive alias', () => {
        for (const theme of PRESETS) {
            for (const suffix of ['', '_round']) {
                const xml = adaptive(`ic_launcher_${theme}${suffix}`)
                expect(xml).toContain(
                    `<monochrome android:drawable="@drawable/ic_talos_fg_${theme}" />`,
                )
            }
        }

        for (const suffix of ['', '_round']) {
            const xml = adaptive(`ic_launcher${suffix}`)
            expect(xml).toContain(
                '<monochrome android:drawable="@drawable/ic_talos_fg_calm" />',
            )
        }
    })

    it('LAUNCHER-SYMBOL-05 generator check proves tracked outputs match the canonical source', () => {
        const python = process.platform === 'win32' ? 'python' : 'python3'
        const result = spawnSync(
            python,
            [resolve(TOOLS, 'gen_theme_icons.py'), '--check'],
            { cwd: process.cwd(), encoding: 'utf8' },
        )

        expect(result.status, result.stderr || result.stdout).toBe(0)
        expect(result.stdout).toContain('CHECK OK')
    })

    // The start animation is now rendered metal, with no path to read. So the pictures it
    // shows are measured against the registered mark. SYMBOL-05 ties that mark to the icon.
    it('LAUNCHER-SYMBOL-06 retains the boot mark and keeps the boot-only wordmark contract', async () => {
        const poses = frames(new Uint8Array(readFileSync(resolve(INTRO, 'poses.bin'))).buffer)
        const last = poses.length - 1
        const { points, nodes } = registeredMark()

        expect(finalFrame.schema).toBe('talos.boot-final-frame/1')
        expect(finalFrame.mark.hex.strokeOpacity).toBe(0.18)
        expect(finalFrame.mark.nodes).toHaveLength(3)
        expect(finalFrame.mark.branches).toHaveLength(2)

        // The poster is also the whole animation when the player cannot start.
        for (const [name, picture, matrix] of [
            ['poster', readFileSync(resolve(INTRO, 'poster.webp')), pose(0)],
            ['final frame', poses[last], pose(last)],
        ] as const) {
            const { missing, stray } = await compareWithMetal(picture, matrix, points)
            expect(missing, `${name}: registered mark without metal`).toEqual([])
            expect(stray, `${name}: metal outside the registered mark`).toEqual([])
        }

        const lenses = litLenses(pose(last))
        expect(lenses).toHaveLength(nodes.length)
        for (const node of nodes) {
            // The lenses sit on the front face of the metal, 14.35 units before the mark.
            const [x, y] = project(pose(last), node, 14.35)
            const nearest = Math.min(...lenses.map(lens => Math.hypot(lens[0] - x, lens[1] - y)))
            expect(nearest, `light on node ${node}`).toBeLessThanOrEqual(1)
        }

        expect(finalFrame.wordmark).toMatchObject({
            text: 'TALOS',
            fontPackage: '@fontsource/orbitron',
            fontVersion: '5.3.0',
            fontWeight: 600,
            letterSpacingEm: 0.35,
            license: 'OFL-1.1',
        })
        expect(BOOT_SOURCE).toContain('font: 600 26px/1 Orbitron')
        expect(BOOT_SOURCE).toContain('letter-spacing: 0.35em')
    })

    it('LAUNCHER-SYMBOL-07 emits LF-only generated resources on every host OS', () => {
        const generated = [
            ...PRESETS.map(theme => resolve(RES, `drawable/ic_talos_fg_${theme}.xml`)),
            ...PRESETS.flatMap(theme => ['', '_round'].map(
                suffix => resolve(RES, `mipmap-anydpi-v26/ic_launcher_${theme}${suffix}.xml`),
            )),
            resolve(RES, 'mipmap-anydpi-v26/ic_launcher.xml'),
            resolve(RES, 'mipmap-anydpi-v26/ic_launcher_round.xml'),
        ]

        for (const path of generated) {
            expect(readFileSync(path).includes(0x0d), path).toBe(false)
        }
    })
})
