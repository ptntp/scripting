// 點陣繪圖：5×7 字型、配色，以及把文字、波形、分隔線換算成「一串圓點」。
// 這裡只算座標，不碰畫面元件，方便在 Node 直接測試；實際畫圖在 view.tsx。

// ── 字型 ─────────────────────────────────────────────────────

// 每個字：寬度＋7 列點陣（每列一個十六進位數字，最高位元在左）
const GLYPHS: Record<string, [number, number[]]> = {}

function define(width: number, table: string): void {
  for (const line of table.trim().split("\n")) {
    const [ch, ...rows] = line.trim().split(/\s+/)
    GLYPHS[ch] = [width, rows.map((row) => parseInt(row, 16))]
  }
}

define(5, `
  A 0e 11 11 1f 11 11 11
  B 1e 11 11 1e 11 11 1e
  C 0e 11 10 10 10 11 0e
  D 1c 12 11 11 11 12 1c
  E 1f 10 10 1e 10 10 1f
  F 1f 10 10 1e 10 10 10
  G 0e 11 10 17 11 11 0f
  H 11 11 11 1f 11 11 11
  J 07 02 02 02 02 12 0c
  K 11 12 14 18 14 12 11
  L 10 10 10 10 10 10 1f
  M 11 1b 15 15 11 11 11
  N 11 11 19 15 13 11 11
  O 0e 11 11 11 11 11 0e
  P 1e 11 11 1e 10 10 10
  Q 0e 11 11 11 15 12 0d
  R 1e 11 11 1e 14 12 11
  S 0f 10 10 0e 01 01 1e
  T 1f 04 04 04 04 04 04
  U 11 11 11 11 11 11 0e
  V 11 11 11 11 11 0a 04
  W 11 11 11 15 15 15 0a
  X 11 11 0a 04 0a 11 11
  Y 11 11 11 0a 04 04 04
  Z 1f 01 02 04 08 10 1f
  0 0e 11 13 15 19 11 0e
  1 04 0c 04 04 04 04 0e
  2 0e 11 01 02 04 08 1f
  3 1f 02 04 02 01 11 0e
  4 02 06 0a 12 1f 02 02
  5 1f 10 1e 01 01 11 0e
  6 06 08 10 1e 11 11 0e
  7 1f 01 02 04 08 08 08
  8 0e 11 11 0e 11 11 0e
  9 0e 11 11 0f 01 02 0c
  ? 0e 11 01 02 04 00 04
  + 00 04 04 1f 04 04 00
  / 00 01 02 04 08 10 00
  _ 00 00 00 00 00 00 1f
  = 00 00 1f 00 1f 00 00
  % 18 19 02 04 08 13 03
  # 0a 0a 1f 0a 1f 0a 0a
  * 00 04 15 0e 15 04 00
  & 0c 12 14 08 15 12 0d
  @ 0e 11 01 0d 15 15 0e
`)
define(4, `
  - 00 00 00 0f 00 00 00
  > 08 04 02 01 02 04 08
  < 01 02 04 08 04 02 01
`)
define(3, `
  I 7 2 2 2 2 2 7
  ( 1 2 4 4 4 2 1
  ) 4 2 1 1 1 2 4
`)
define(2, `
  . 0 0 0 0 0 3 3
  : 0 3 3 0 3 3 0
  , 0 0 0 0 3 1 2
`)
define(1, `
  ! 1 1 1 1 1 0 1
  ' 1 1 0 0 0 0 0
`)
GLYPHS[" "] = [3, [0, 0, 0, 0, 0, 0, 0]]

export const GLYPH_ROWS = 7
const GAP = 1 // 字與字之間空一格

/**
 * 換成字型畫得出來的文字：去掉重音符號、轉大寫、略過沒有字形的字元。
 * 中文 Wi-Fi 名稱之類整段都畫不出來時回傳 fallback。
 */
export function toDotText(text: string, fallback = "?"): string {
  const plain = String(text ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[‘’]/g, "'")
    .toUpperCase()
  const kept = Array.from(plain).filter((ch) => GLYPHS[ch]).join("").replace(/ {2,}/g, " ").trim()
  return /[A-Z0-9]/.test(kept) ? kept : fallback
}

/** 文字寬度（以格為單位） */
export function textCols(text: string): number {
  let cols = 0
  for (const ch of text) cols += (GLYPHS[ch] ?? GLYPHS["?"])[0] + GAP
  return Math.max(0, cols - GAP)
}

/** 放不下時從尾端截斷並加上「..」 */
export function truncate(text: string, maxCols: number): string {
  if (textCols(text) <= maxCols) return text
  let cut = text
  while (cut.length > 1 && textCols(`${cut}..`) > maxCols) cut = cut.slice(0, -1)
  return `${cut.trimEnd()}..`
}

// ── 配色 ─────────────────────────────────────────────────────

export type ThemeKey = "vermilion" | "mono" | "matrix"

export interface Theme {
  chassis: string // 外殼底色
  screen: string // 面板底色
  button: string
  // 下面幾個用半透明色：iOS 的「染色」主畫面會忽略顏色、只看透明度，層次才不會消失
  mesh: string
  edge: string
  dim: string
  unlit: string
  fg: string
  accent: string
  warn: string
  bad: string
}

export const THEMES: Record<ThemeKey, Theme> = {
  vermilion: {
    chassis: "#181818", screen: "#0D0D0D", button: "#202020",
    mesh: "rgba(255,255,255,0.06)", edge: "rgba(255,255,255,0.13)",
    dim: "rgba(244,244,242,0.52)", unlit: "rgba(244,244,242,0.13)",
    fg: "#F4F4F2", accent: "#EA5127", warn: "#F09C27", bad: "#FF2E2E",
  },
  mono: {
    chassis: "#141414", screen: "#080808", button: "#1A1A1A",
    mesh: "rgba(255,255,255,0.06)", edge: "rgba(255,255,255,0.15)",
    dim: "rgba(255,255,255,0.50)", unlit: "rgba(255,255,255,0.13)",
    fg: "#FFFFFF", accent: "#FFFFFF", warn: "#D4D4D4", bad: "#FF2E2E",
  },
  matrix: {
    chassis: "#081209", screen: "#040A05", button: "#0B1A0C",
    mesh: "rgba(0,255,65,0.08)", edge: "rgba(0,255,65,0.20)",
    dim: "rgba(0,255,65,0.55)", unlit: "rgba(0,255,65,0.14)",
    fg: "#00FF41", accent: "#00FF41", warn: "#FFB000", bad: "#FF4D4D",
  },
}

/** 實色底上的文字顏色：亮底用黑字，暗底用白字 */
export function inkOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16)
  const luma = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)
  return luma > 150 ? "#0A0A0A" : "#F7F7F5"
}

// ── 場景 ─────────────────────────────────────────────────────

/** 一串等距圓點：第一點的圓心、點數、方向 */
export interface Run {
  x: number
  y: number
  n: number
  down?: boolean
}

/** 同顏色、同間距、同大小的圓點，畫的時候合成一條路徑 */
export interface DotGroup {
  color: string
  step: number
  size: number
  runs: Run[]
}

export interface Panel {
  x: number
  y: number
  w: number
  h: number
  r: number
  fill: string
  edge?: string
  edgeWidth?: number
}

export interface Shape {
  points: Array<{ x: number; y: number }>
  color: string
  /** 有值＝描邊，沒有＝填滿 */
  line?: number
  closed?: boolean
}

export interface TextOptions {
  align?: "left" | "center" | "right"
  maxWidth?: number
}

export class Scene {
  readonly width: number
  readonly height: number
  panels: Panel[] = []
  groups: DotGroup[] = []
  shapes: Shape[] = []

  constructor(width: number, height: number) {
    this.width = width
    this.height = height
  }

  dots(color: string, step: number, size: number, list: Run[]): void {
    const runs = list.filter((run) => run.n > 0)
    if (!runs.length) return
    const found = this.groups.find((g) => g.color === color && g.step === step && g.size === size)
    if (found) found.runs.push(...runs)
    else this.groups.push({ color, step, size, runs })
  }

  /** 單一圓點（給圓心與直徑） */
  dot(color: string, x: number, y: number, size: number): void {
    this.dots(color, size, size, [{ x, y, n: 1 }])
  }

  /** 畫一行字，(x, y) 是左上角（或依 align 的對齊點）；回傳實際寬度 */
  text(raw: string, x: number, y: number, step: number, color: string, options: TextOptions = {}): number {
    const text = options.maxWidth ? truncate(raw, options.maxWidth / step) : raw
    const width = textCols(text) * step
    let left = x
    if (options.align === "right") left = x - width
    else if (options.align === "center") left = x - width / 2

    const runs: Run[] = []
    for (const ch of text) {
      const [cols, rows] = GLYPHS[ch] ?? GLYPHS["?"]
      rows.forEach((bits, row) => {
        let start = -1
        for (let col = 0; col <= cols; col++) {
          const lit = col < cols && ((bits >> (cols - 1 - col)) & 1) === 1
          if (lit && start < 0) start = col
          if (!lit && start >= 0) {
            runs.push({ x: left + (start + 0.5) * step, y: y + (row + 0.5) * step, n: col - start })
            start = -1
          }
        }
      })
      left += (cols + GAP) * step
    }
    this.dots(color, step, step * 0.82, runs)
    return width
  }

  /** 一排橫向圓點（分隔線） */
  rule(color: string, x: number, y: number, width: number): void {
    this.dots(color, 6, 1.9, [{ x, y, n: Math.floor(width / 6) + 1 }])
  }

  /** 一排直向圓點（分隔線） */
  column(color: string, x: number, y: number, height: number): void {
    this.dots(color, 6, 1.9, [{ x, y, n: Math.floor(height / 6) + 1, down: true }])
  }

  /** 延遲波形：每筆樣本是一對直排圓點，越高越慢；失敗的樣本整排亮紅色 */
  wave(theme: Theme, live: string, hist: number[], box: { x: number; y: number; w: number; h: number },
    groups: number, rows: number, ratio: number): void {
    const groupWidth = box.w / groups
    const rowStep = box.h / rows
    const pair = groupWidth * 0.4
    const size = Math.min(pair, rowStep) * 0.76
    const samples = hist.slice(-groups)
    const peak = Math.max(100, ...samples)
    const active = Math.round(groups * Math.max(0.12, Math.min(1, ratio)))
    for (let g = 0; g < groups; g++) {
      const value = samples[g - (groups - samples.length)]
      const failed = value !== undefined && value <= 0
      let lit = 2
      if (failed) lit = rows
      else if (value !== undefined) lit = Math.max(2, Math.min(rows, Math.round(1.5 + (value / peak) * (rows - 1.5))))
      const color = failed ? theme.bad : g < active ? live : theme.dim
      const x = box.x + g * groupWidth + size / 2
      const y = box.y + (rows - lit + 0.5) * rowStep
      this.dots(color, rowStep, size, [{ x, y, n: lit, down: true }, { x: x + pair, y, n: lit, down: true }])
    }
  }

  /** 通過比例的點狀進度條，分界處有一根直的游標 */
  bar(theme: Theme, live: string, x: number, y: number, width: number, ratio: number): void {
    const step = 4.6
    const count = Math.floor(width / step)
    const split = Math.min(count - 1, Math.round(count * Math.max(0.05, Math.min(1, ratio))))
    this.dots(live, step, 2.7, [{ x, y, n: split }])
    this.dots(theme.unlit, step, 2.7, [{ x: x + split * step, y, n: count - split }])
    this.dots(theme.fg, 3.1, 2.7, [{ x: x + split * step, y: y - 3.1, n: 3, down: true }])
  }

  panel(panel: Panel): void {
    this.panels.push(panel)
  }

  circle(cx: number, cy: number, r: number, fill: string, edge?: string, edgeWidth = 1.8): void {
    this.panels.push({ x: cx - r, y: cy - r, w: r * 2, h: r * 2, r, fill, edge, edgeWidth })
  }

  shield(cx: number, cy: number, s: number, color: string, filled: boolean): void {
    const at = (dx: number, dy: number) => ({ x: cx + dx * s, y: cy + dy * s })
    this.shapes.push({
      points: [at(0, -0.52), at(0.44, -0.34), at(0.38, 0.14), at(0, 0.54), at(-0.38, 0.14), at(-0.44, -0.34)],
      color, closed: true, line: filled ? undefined : 2.6,
    })
  }

  wifi(cx: number, cy: number, s: number, color: string): void {
    for (const radius of [0.6, 0.34]) {
      const points = []
      for (let deg = -138; deg <= -42; deg += 8) {
        const a = (deg * Math.PI) / 180
        points.push({ x: cx + Math.cos(a) * radius * s, y: cy + 0.32 * s + Math.sin(a) * radius * s })
      }
      this.shapes.push({ points, color, line: 2.6 })
    }
    this.dot(color, cx, cy + 0.32 * s, 0.2 * s)
  }

  cellular(cx: number, cy: number, s: number, color: string): void {
    this.bars(color, [0.28, 0.52, 0.76].map((h, i) => ({
      x: cx - 0.42 * s + i * 0.32 * s, y: cy + 0.38 * s - h * s, w: 0.2 * s, h: h * s,
    })))
  }

  pause(cx: number, cy: number, h: number, color: string): void {
    this.bars(color, [-0.34, 0.1].map((dx) => ({ x: cx + dx * h, y: cy - h / 2, w: 0.24 * h, h })))
  }

  private bars(color: string, rects: Array<{ x: number; y: number; w: number; h: number }>): void {
    for (const { x, y, w, h } of rects) {
      this.shapes.push({
        points: [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }], color, closed: true,
      })
    }
  }
}
