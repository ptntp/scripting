// 漢語拼音小卡核心回歸測試（不需安裝套件）
// 執行：在 repo 根目錄 `node --test tests/*.mjs`（需 Node 22.18+，原生支援 import .ts）
// 也檢查 Scripting 版的內容、配色與 Scriptable 原版一致，改其中一邊時另一邊要跟著改。
import { test, beforeEach } from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

const card = await import("../PinyinCard/src/pinyin.ts")

let storage
beforeEach(() => {
  storage = new Map()
  globalThis.Storage = {
    get: (k) => (storage.has(k) ? storage.get(k) : null),
    set: (k, v) => { storage.set(k, v); return true },
    remove: (k) => { storage.delete(k) },
  }
})

// 取出 Scriptable 原版某兩個標題之間的常數宣告，回傳指定的常數
function fromOriginal(startMark, endMark, names) {
  const src = readFileSync(new URL("../scriptable/PinyinCard.js", import.meta.url), "utf8")
  const start = src.indexOf(startMark)
  const end = src.indexOf(endMark, start)
  assert.ok(start >= 0 && end > start, `找不到原版的「${startMark}」區塊`)
  return new Function(`${src.slice(start, end)}\nreturn { ${names.join(", ")} }`)()
}

test("版本號和 script.json 一致", () => {
  const meta = JSON.parse(readFileSync(new URL("../PinyinCard/script.json", import.meta.url), "utf8"))
  assert.equal(card.VERSION, meta.version)
})

test("內容與 Scriptable 原版一致", () => {
  const orig = fromOriginal("/* ───────── 內容", "/* ───────── 配色", ["FINALS", "COMPOUNDS", "INITIALS", "V_KEYS", "EXAMPLES"])
  assert.deepEqual(card.FINALS, orig.FINALS)
  assert.deepEqual(card.COMPOUNDS, orig.COMPOUNDS)
  assert.deepEqual(card.INITIALS, orig.INITIALS)
  assert.deepEqual(card.V_KEYS, orig.V_KEYS)
  assert.deepEqual(card.EXAMPLES, orig.EXAMPLES)
})

test("配色與 Scriptable 原版一致", () => {
  const orig = fromOriginal("const PALETTES", "function makeTheme", ["PALETTES"])
  assert.deepEqual(card.PALETTES, orig.PALETTES)
})

test("auto 配色：淺色用 paper、深色用 teal", () => {
  const t = card.makeTheme("auto")
  assert.deepEqual(t.bg, { light: "#FCFCFC", dark: "#2C575D" })
  assert.equal(card.makeTheme("paper").title, "#1E4C86")
  assert.equal(card.makeTheme("不存在").bg, "#2C575D")
})

test("換頁：下一頁、上一頁循環", () => {
  assert.equal(card.stepPage(1, "next"), 2)
  assert.equal(card.stepPage(2, "next"), 1)
  assert.equal(card.stepPage(1, "prev"), 2)
  assert.equal(card.stepPage(2, "prev"), 1)
  assert.equal(card.stepPage(9, "next"), 2) // 壞掉的頁碼當成第 1 頁
})

test("換頁會存起來，下次讀到同一頁", () => {
  assert.equal(card.loadPage(), 1)
  assert.equal(card.flip("next"), 2)
  assert.equal(card.loadPage(), 2)
  assert.equal(card.flip("next"), 1)
  storage.set("pinyin-card-page", "abc")
  assert.equal(card.loadPage(), 1)
})

test("小工具參數：1 或 2 固定頁，其他不固定", () => {
  assert.equal(card.pinnedPageOf("1"), 1)
  assert.equal(card.pinnedPageOf(" 2 "), 2)
  assert.equal(card.pinnedPageOf(""), null)
  assert.equal(card.pinnedPageOf("3"), null)
  assert.equal(card.pinnedPageOf(undefined), null)
})

test("設定：缺漏或錯誤的欄位用預設值", () => {
  assert.deepEqual(card.getSettings(), card.DEFAULT_SETTINGS)
  const s = card.normalizeSettings({ theme: "x", showExamples: "yes", fontScale: 9, zhuyinFont: "  PingFangTC-Semibold " })
  assert.equal(s.theme, "teal")
  assert.equal(s.showExamples, true)
  assert.equal(s.fontScale, 1)
  assert.equal(s.zhuyinFont, "PingFangTC-Semibold")
  card.saveSettings({ ...card.DEFAULT_SETTINGS, theme: "paper", fontScale: 1.05, showExamples: false })
  const back = card.getSettings()
  assert.equal(back.theme, "paper")
  assert.equal(back.fontScale, 1.05)
  assert.equal(back.showExamples, false)
})

test("縮放：440×956 的特大小工具約為 1 倍，且不超過寬度比例", () => {
  const size = { width: 374, height: 606 }
  const p1 = card.fitScale(size, card.pageSpec(1, true))
  const p2 = card.fitScale(size, card.pageSpec(2, true))
  assert.ok(p1 > 0.98 && p1 <= 374 / 376, `第 1 頁 ${p1}`)
  assert.ok(p2 > 0.98 && p2 <= 374 / 376, `第 2 頁 ${p2}`)
  // 「大」尺寸較矮，縮小到放得進去，但按鈕高度不小於 24pt
  const large = { width: 338, height: 354 }
  const s = card.fitScale(large, card.pageSpec(1, true))
  assert.ok(s < 0.6)
  assert.ok(Math.max(card.BUTTON_MIN_H, card.HEADER_H * s) + (card.pageSpec(1, true).contentH - card.HEADER_H) * s
    <= large.height - card.FLEX_MIN * 4 + 0.001)
})

test("沒有實際尺寸時用備用尺寸", () => {
  assert.deepEqual(card.widgetSize("systemLarge", null), { width: 338, height: 354 })
  assert.deepEqual(card.widgetSize("systemLarge", { width: 360, height: 376 }), { width: 360, height: 376 })
  assert.deepEqual(card.widgetSize("systemExtraLargePortrait", { width: 0, height: 0 }), { width: 338, height: 547 })
})
