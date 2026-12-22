// 漢語拼音小卡：內容、配色、設定、換頁狀態與縮放計算（不含畫面，方便測試）。
// 內容與版面數字沿用 Scriptable 原版（repo 根目錄 scriptable/PinyinCard.js）。

/** 版本號，要和 script.json 的 version 一致（測試會檢查） */
export const VERSION = "1.0.3"

// ───────── 內容 ─────────

/** 一格：[注音, 拼音] 或 [注音, 單獨時, 拼聲母時] */
export type Cell = string[]

// 韻母：[注音, 拼音]
export const FINALS: Cell[][] = [
  [["ㄚ", "a"], ["ㄛ", "o"], ["ㄜ", "e"], ["ㄝ", "e"]],
  [["ㄞ", "ai"], ["ㄟ", "ei"], ["ㄠ", "ao"], ["ㄡ", "ou"]],
  [["ㄢ", "an"], ["ㄣ", "en"], ["ㄤ", "ang"], ["ㄥ", "eng"]],
  [["ㄦ", "er"]],
]

// 結合韻母：[注音, 單獨時, 拼聲母時]；每組是一張卡片
export const COMPOUNDS: Cell[][][] = [
  [
    [["ㄧ", "yi", "i"], ["ㄧㄚ", "ya", "ia"], ["ㄧㄛ", "yo", "io"], ["ㄧㄝ", "ye", "ie"], ["ㄧㄠ", "yao", "iao"]],
    [["ㄧㄡ", "you", "iu"], ["ㄧㄢ", "yan", "ian"], ["ㄧㄣ", "yin", "in"], ["ㄧㄤ", "yang", "iang"], ["ㄧㄥ", "ying", "ing"]],
  ],
  [
    [["ㄨ", "wu", "u"], ["ㄨㄚ", "wa", "ua"], ["ㄨㄛ", "wo", "uo"], ["ㄨㄞ", "wai", "uai"], ["ㄨㄟ", "wei", "ui"]],
    [["ㄨㄢ", "wan", "uan"], ["ㄨㄣ", "wen", "un"], ["ㄨㄤ", "wang", "uang"], ["ㄨㄥ", "weng", "ong"]],
  ],
  [
    [["ㄩ", "yu", "u"], ["ㄩㄝ", "yue", "ue"], ["ㄩㄢ", "yuan", "uan"], ["ㄩㄣ", "yun", "un"], ["ㄩㄥ", "yong", "iong"]],
  ],
]

// 聲母：[注音, 拼音]
export const INITIALS: Cell[][] = [
  [["ㄅ", "b"], ["ㄆ", "p"], ["ㄇ", "m"], ["ㄈ", "f"]],
  [["ㄉ", "d"], ["ㄊ", "t"], ["ㄋ", "n"], ["ㄌ", "l"]],
  [["ㄍ", "g"], ["ㄎ", "k"], ["ㄏ", "h"]],
  [["ㄐ", "j"], ["ㄑ", "q"], ["ㄒ", "x"]],
  [["ㄓ", "zh"], ["ㄔ", "ch"], ["ㄕ", "sh"], ["ㄖ", "r"]],
  [["ㄗ", "z"], ["ㄘ", "c"], ["ㄙ", "s"]],
]

// 鍵盤輸入：以 v 代替 ü
export const V_KEYS: Cell[] = [["ㄋㄩ", "nv"], ["ㄌㄩ", "lv"]]

// 拼讀範例：[注音, 聲母, 韻母]；聲母留空 = 單獨成音
export const EXAMPLES: [string, string, string][][] = [
  [["ㄧㄡ", "", "you"], ["ㄌㄧㄡ", "l", "iu"]],
  [["ㄩㄢ", "", "yuan"], ["ㄐㄩㄢ", "j", "uan"]],
]

// ───────── 配色 ─────────

export type ThemeName = "teal" | "paper" | "auto"
export type PaletteKey = "bg" | "card" | "cardAlt" | "button" | "title" | "sub" | "zhuyin" | "solo" | "joined"
export type Palette = Record<PaletteKey, string>
/** 單一顏色，或依系統深淺色切換的 { light, dark } */
export type ColorValue = string | { light: string; dark: string }

export const PALETTES: Record<"teal" | "paper", Palette> = {
  teal: {
    bg: "#2C575D", card: "#1B464C", cardAlt: "#1B464C", button: "#3D6B71",
    title: "#FFFFFF", sub: "#BCD2D7", zhuyin: "#FFFFFF", solo: "#F0C07C", joined: "#9CD4F6",
  },
  paper: {
    bg: "#FCFCFC", card: "#E8F0F8", cardAlt: "#F4F0E8", button: "#E8F0F8",
    title: "#1E4C86", sub: "#7A7F87", zhuyin: "#1A1A18", solo: "#224B7B", joined: "#954618",
  },
}

/** "auto"：淺色用 paper、深色用 teal（和原版 Color.dynamic 相同） */
export function makeTheme(name: string): Record<PaletteKey, ColorValue> {
  const theme = {} as Record<PaletteKey, ColorValue>
  for (const key of Object.keys(PALETTES.teal) as PaletteKey[]) {
    theme[key] = name === "auto"
      ? { light: PALETTES.paper[key], dark: PALETTES.teal[key] }
      : (PALETTES[name as "teal" | "paper"] ?? PALETTES.teal)[key]
  }
  return theme
}

// ───────── 設定（在 App 內修改，存在本機 Storage） ─────────

export interface Settings {
  theme: ThemeName // "teal" 深色青綠｜"paper" 淺色（PDF 小卡配色）｜"auto" 跟隨系統深淺色
  showExamples: boolean // 第 2 頁是否顯示「拼讀範例」
  tapAnywhere: boolean // 點小工具任何位置都換到下一頁
  fontScale: number // 整體大小微調，例如 1.05 = 放大 5%
  zhuyinFont: string // 注音字體，留空 = 系統字體；例："PingFangTC-Semibold"
  pinyinFont: string // 拼音字體，留空 = 系統粗體；例："AvenirNext-Bold"
}

export const DEFAULT_SETTINGS: Settings = {
  theme: "teal",
  showExamples: true,
  tapAnywhere: false,
  fontScale: 1.0,
  zhuyinFont: "",
  pinyinFont: "",
}

export const FONT_SCALES = [0.85, 0.9, 0.95, 1.0, 1.05, 1.1, 1.15]

const SETTINGS_KEY = "pinyin-card-settings"
const PAGE_KEY = "pinyin-card-page"

function readJSON(key: string): any {
  try {
    const raw = Storage.get<any>(key)
    if (raw == null) return null
    return typeof raw === "string" ? JSON.parse(raw) : raw
  } catch (_) {
    return null
  }
}

/** 讀取設定；欄位缺漏或型別不對時用預設值補上 */
export function normalizeSettings(raw: any): Settings {
  const s = { ...DEFAULT_SETTINGS }
  if (!raw || typeof raw !== "object") return s
  if (raw.theme === "teal" || raw.theme === "paper" || raw.theme === "auto") s.theme = raw.theme
  if (typeof raw.showExamples === "boolean") s.showExamples = raw.showExamples
  if (typeof raw.tapAnywhere === "boolean") s.tapAnywhere = raw.tapAnywhere
  const scale = Number(raw.fontScale)
  if (Number.isFinite(scale) && scale >= 0.5 && scale <= 1.5) s.fontScale = scale
  if (typeof raw.zhuyinFont === "string") s.zhuyinFont = raw.zhuyinFont.trim()
  if (typeof raw.pinyinFont === "string") s.pinyinFont = raw.pinyinFont.trim()
  return s
}

export function getSettings(): Settings {
  return normalizeSettings(readJSON(SETTINGS_KEY))
}

export function saveSettings(next: Settings): Settings {
  const s = normalizeSettings(next)
  try { Storage.set(SETTINGS_KEY, JSON.stringify(s)) } catch (_) {}
  return s
}

// ───────── 換頁 ─────────

export const PAGE_COUNT = 2
export type PageDir = "next" | "prev"

export function clampPage(n: unknown): number {
  const v = parseInt(String(n), 10)
  return v >= 1 && v <= PAGE_COUNT ? v : 1
}

export function loadPage(): number {
  let raw: any = null
  try { raw = Storage.get<any>(PAGE_KEY) } catch (_) {}
  return clampPage(raw)
}

export function savePage(n: number) {
  try { Storage.set(PAGE_KEY, String(clampPage(n))) } catch (_) {}
}

export function stepPage(page: number, dir: PageDir): number {
  const p = clampPage(page)
  return dir === "prev" ? ((p + PAGE_COUNT - 2) % PAGE_COUNT) + 1 : (p % PAGE_COUNT) + 1
}

/** 換頁並存起來，回傳新的頁碼 */
export function flip(dir: PageDir): number {
  const next = stepPage(loadPage(), dir)
  savePage(next)
  return next
}

/** 小工具參數填 1 或 2 = 固定顯示那一頁 */
export function pinnedPageOf(param: unknown): number | null {
  const s = String(param ?? "").trim()
  return /^[12]$/.test(s) ? Number(s) : null
}

// ───────── 版面基準（以 440×956 pt 螢幕的特大小工具為 1 倍） ─────────

export const DESIGN_W = 376 // 小工具寬
export const CONTENT_W = 348 // 內容寬
export const PAD_TOP = 14
export const PAD_BOTTOM = 12
export const GAP = 8 // 並排卡片的間距
export const FLEX_MIN = 8 // 每個彈性間距預留的最小高度（不隨縮放）
export const HEADER_H = 26 // 標題列高度
export const BUTTON_MIN_H = 24 // 換頁按鈕最小高度（不隨縮放，避免太難點）

export interface PageSpec {
  title: string
  contentH: number // 該頁在 1 倍時的固定高度（含上下留白）
  flexCount: number // 彈性間距的數量
}

export function pageSpec(page: number, showExamples: boolean): PageSpec {
  return clampPage(page) === 1
    ? { title: "韻母", contentH: 580, flexCount: 4 }
    : { title: "聲母", contentH: showExamples ? 540 : 448, flexCount: showExamples ? 3 : 2 }
}

/** 算出整頁放得進小工具的縮放比例（與原版 fitScale 相同） */
export function fitScale(size: { width: number; height: number }, spec: PageSpec): number {
  const room = size.height - FLEX_MIN * spec.flexCount
  let s = room / spec.contentH
  if (HEADER_H * s < BUTTON_MIN_H) s = (room - BUTTON_MIN_H) / (spec.contentH - HEADER_H)
  return Math.min(size.width / DESIGN_W, s)
}

/** 依縮放比例換算 pt，取到 0.5 */
export function scaler(U: number) {
  return (n: number) => Math.round(n * U * 2) / 2
}

/** 支援的尺寸：特大（直）、大、特大（iPad 橫） */
export const SUPPORTED_FAMILIES = ["systemExtraLargePortrait", "systemLarge", "systemExtraLarge"]

// 拿不到 Widget.displaySize 時的備用尺寸（寧可略小，不要被裁切）
const FALLBACK_SIZE: Record<string, { width: number; height: number }> = {
  systemLarge: { width: 338, height: 354 },
  systemExtraLarge: { width: 715, height: 354 },
  systemExtraLargePortrait: { width: 338, height: 547 },
}

export function widgetSize(family: string, display?: { width: number; height: number } | null) {
  if (display && display.width > 0 && display.height > 0) return { width: display.width, height: display.height }
  return FALLBACK_SIZE[family] ?? FALLBACK_SIZE.systemLarge
}
