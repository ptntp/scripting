// 注音／漢語拼音對照小工具（Scriptable 原版的 Scripting 改寫）。
// 第 1 頁：韻母＋結合韻母；第 2 頁：聲母＋鍵盤輸入 nv／lv（＋拼讀範例）。
// 尺寸：特大（直）最清楚；「大」也能顯示，只是字比較小。其他尺寸只顯示提示。
// 換頁：點右上角的〈 〉。小工具參數填 1 或 2 = 固定顯示那一頁、不顯示按鈕。
import { Button, HStack, Image, Spacer, Text, VStack, Widget } from "scripting"
import { FlipPageIntent } from "./app_intents"
import type { Cell, ColorValue, PaletteKey, Settings } from "./src/pinyin"
import {
  BUTTON_MIN_H,
  COMPOUNDS,
  CONTENT_W,
  EXAMPLES,
  FINALS,
  GAP,
  HEADER_H,
  INITIALS,
  PAD_BOTTOM,
  PAD_TOP,
  PAGE_COUNT,
  SUPPORTED_FAMILIES,
  V_KEYS,
  fitScale,
  getSettings,
  loadPage,
  makeTheme,
  pageSpec,
  pinnedPageOf,
  scaler,
  widgetSize,
} from "./src/pinyin"

// ───────── 畫面共用狀態（每次更新重新計算） ─────────

let S: Settings = getSettings()
let T: Record<PaletteKey, ColorValue> = makeTheme(S.theme)
let u = scaler(1)

const fullWidth = () => u(CONTENT_W)
const halfWidth = () => Math.floor(fullWidth() - u(GAP)) / 2 // 兩張並排卡片的寬度，加起來不超過內容寬

// ───────── 元件 ─────────

type Weight = "regular" | "medium" | "semibold" | "bold"

function fontOf(custom: string, size: number, weight: Weight): any {
  return custom ? { font: { name: custom, size } } : { font: size, fontWeight: weight }
}

const zhFont = (size: number) => fontOf(S.zhuyinFont, u(size), "semibold")
const pyFont = (size: number) => fontOf(S.pinyinFont, u(size), "bold")
const sysFont = (size: number, weight: Weight) => fontOf("", u(size), weight)

function Label({ text, font, color }: { text: string; font: any; color: ColorValue }) {
  return <Text {...font} foregroundStyle={color} lineLimit={1} minScaleFactor={0.6}>{text}</Text>
}

/** 固定高度的空白 */
function VGap({ h }: { h: number }) {
  return <Spacer frame={{ height: h }} />
}

interface CardStyle {
  cellW: number
  zhSize: number
  pySize: number
  padV: number
  padL: number
  padR: number
  color: ColorValue
  rowGap?: number
  width?: number // 已換算好的 pt；沒有 = 依內容決定寬度
}

/** 一格：注音在上，拼音在下（第三行是「拼聲母時」的寫法） */
function CellView({ cell, o }: { cell: Cell; o: CardStyle }) {
  return (
    <VStack alignment="leading" spacing={0} frame={{ width: u(o.cellW), alignment: "leading" }}>
      <Label text={cell[0]} font={zhFont(o.zhSize)} color={T.zhuyin} />
      <Label text={cell[1]} font={pyFont(o.pySize)} color={T.solo} />
      {cell.length > 2 ? <Label text={cell[2]} font={pyFont(o.pySize)} color={T.joined} /> : null}
    </VStack>
  )
}

/** 卡片：外層負責寬度與底色，內層負責內距，避免互相影響 */
function Card({ rows, o }: { rows: Cell[][]; o: CardStyle }) {
  return (
    <VStack
      spacing={0}
      frame={o.width ? { width: o.width, alignment: "leading" } : undefined}
      background={{ style: o.color, shape: { type: "rect", cornerRadius: u(12) } }}
    >
      <VStack
        alignment="leading"
        spacing={u(o.rowGap ?? 6)}
        padding={{ top: u(o.padV), leading: u(o.padL), bottom: u(o.padV - 1), trailing: u(o.padR) }}
      >
        {rows.map((cells) => (
          <HStack spacing={0}>
            {cells.map((cell) => <CellView cell={cell} o={o} />)}
            {o.width ? <Spacer minLength={0} /> : null}
          </HStack>
        ))}
      </VStack>
    </VStack>
  )
}

function SectionTitle({ title, notes }: { title: string; notes: [string, ColorValue, ("regular" | undefined)?][] }) {
  return (
    <HStack alignment="lastTextBaseline" spacing={u(10)}>
      <Label text={title} font={sysFont(17, "bold")} color={T.title} />
      {notes.map(([label, color, weight]) => (
        <Label text={label} font={weight === "regular" ? sysFont(13, "regular") : sysFont(12.5, "semibold")} color={color} />
      ))}
      <Spacer minLength={0} />
    </HStack>
  )
}

function PagerButton({ dir, active }: { dir: "prev" | "next"; active: boolean }) {
  const h = Math.max(BUTTON_MIN_H, u(HEADER_H))
  const w = Math.max(30, u(32))
  const body = (
    <VStack
      frame={{ width: w, height: h }}
      background={{ style: T.button, shape: { type: "rect", cornerRadius: h / 2 } }}
    >
      <Image systemName={dir === "prev" ? "chevron.left" : "chevron.right"} font={12} fontWeight="bold" foregroundStyle={T.title} />
    </VStack>
  )
  return active ? <Button intent={FlipPageIntent(dir)} buttonStyle="plain">{body}</Button> : body
}

function Header({ title, page, pinned }: { title: string; page: number; pinned: boolean }) {
  // 「點任何位置都換頁」時整個小工具就是一顆按鈕，〈 〉只當提示
  const active = !S.tapAnywhere
  return (
    <HStack alignment="center" spacing={0}>
      <Label text={title} font={sysFont(18, "bold")} color={T.title} />
      <Spacer />
      <Label text={`${page}/${PAGE_COUNT}`} font={sysFont(14, "medium")} color={T.sub} />
      {pinned ? null : (
        <HStack spacing={u(6)} padding={{ leading: u(10) }}>
          <PagerButton dir="prev" active={active} />
          <PagerButton dir="next" active={active} />
        </HStack>
      )}
    </HStack>
  )
}

// ───────── 第 1 頁：韻母＋結合韻母 ─────────

function FinalsPage() {
  const small: CardStyle = { cellW: 36, zhSize: 16.5, pySize: 15, padV: 7, padL: 10, padR: 0, color: T.cardAlt }
  const half = halfWidth()
  return (
    <VStack alignment="leading" spacing={0}>
      <VGap h={u(10)} />
      <HStack spacing={u(GAP)}>
        <Card rows={[FINALS[0]]} o={{ ...small, width: half }} />
        <Card rows={[FINALS[1]]} o={{ ...small, width: half }} />
      </HStack>
      <VGap h={u(6)} />
      <HStack spacing={u(GAP)}>
        <Card rows={[FINALS[2]]} o={{ ...small, width: half }} />
        <Card rows={[FINALS[3]]} o={{ ...small, padR: 4 }} />
        <Spacer minLength={0} />
      </HStack>

      <Spacer minLength={u(6)} />
      <SectionTitle title="結合韻母" notes={[["單獨時", T.solo], ["拼聲母時", T.joined]]} />
      <VGap h={u(5)} />
      {COMPOUNDS.map((rows, i) => (
        <VStack alignment="leading" spacing={0}>
          {i > 0 ? <Spacer minLength={u(5)} /> : null}
          <Card
            rows={rows}
            o={{ width: fullWidth(), rowGap: 6, cellW: 64.5, zhSize: 16.5, pySize: 15, padV: 8, padL: 10, padR: 0, color: T.cardAlt }}
          />
        </VStack>
      ))}
      <Spacer minLength={0} />
    </VStack>
  )
}

// ───────── 第 2 頁：聲母＋ nv／lv ─────────

function ExampleRow({ pair }: { pair: [string, string, string][] }) {
  return (
    <HStack alignment="center" spacing={0}>
      {pair.map(([zh, initial, final]) => (
        <HStack spacing={0}>
          <HStack spacing={0} frame={{ width: u(72), alignment: "leading" }}>
            <Label text={zh} font={zhFont(19)} color={T.zhuyin} />
          </HStack>
          <HStack spacing={0} frame={{ width: u(30), alignment: "leading" }}>
            <Label text="→" font={sysFont(15, "regular")} color={T.sub} />
          </HStack>
          <HStack spacing={0} frame={{ width: u(62), alignment: "leading" }}>
            {initial ? <Label text={initial} font={pyFont(19)} color={T.zhuyin} /> : null}
            <Label text={final} font={pyFont(19)} color={initial ? T.joined : T.solo} />
          </HStack>
        </HStack>
      ))}
      <Spacer minLength={0} />
    </HStack>
  )
}

function InitialsPage() {
  const big: CardStyle = { cellW: 36.5, zhSize: 24, pySize: 21, padV: 12, padL: 11, padR: 0, color: T.card }
  const half = halfWidth()
  const pairs: Cell[][][] = []
  for (let i = 0; i < INITIALS.length; i += 2) pairs.push([INITIALS[i], INITIALS[i + 1]])
  return (
    <VStack alignment="leading" spacing={0}>
      <VGap h={u(10)} />
      <VStack alignment="leading" spacing={u(GAP)}>
        {pairs.map(([a, b]) => (
          <HStack spacing={u(GAP)}>
            <Card rows={[a]} o={{ ...big, width: half }} />
            <Card rows={[b]} o={{ ...big, width: half }} />
          </HStack>
        ))}
      </VStack>

      <Spacer minLength={u(8)} />
      <SectionTitle title="鍵盤輸入" notes={[["以 v 代替 ü", T.sub, "regular"]]} />
      <VGap h={u(5)} />
      <HStack spacing={0}>
        <Card rows={[V_KEYS]} o={{ ...big, cellW: 64, padR: 4 }} />
        <Spacer minLength={0} />
      </HStack>

      {S.showExamples ? <Spacer minLength={u(8)} /> : null}
      {S.showExamples ? <SectionTitle title="拼讀範例" notes={[]} /> : null}
      {S.showExamples ? <VGap h={u(3)} /> : null}
      {S.showExamples ? (
        <VStack alignment="leading" spacing={u(3)}>
          {EXAMPLES.map((pair) => <ExampleRow pair={pair} />)}
        </VStack>
      ) : null}
      <Spacer minLength={0} />
    </VStack>
  )
}

// ───────── 組裝 ─────────

function UnsupportedView() {
  return (
    <VStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }} widgetBackground={T.bg}>
      <VStack alignment="leading" spacing={4} padding={12} frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "topLeading" }}>
        <Text font={14} fontWeight="bold" foregroundStyle={T.title}>注音／拼音對照</Text>
        <Text font={12} foregroundStyle={T.sub}>請改用「特大」或「大」尺寸</Text>
      </VStack>
    </VStack>
  )
}

function CardView({ page, pinned }: { page: number; pinned: boolean }) {
  const spec = pageSpec(page, S.showExamples)
  const column = (
    <VStack alignment="leading" spacing={0} frame={{ width: fullWidth(), maxHeight: "infinity", alignment: "topLeading" }}>
      <Header title={spec.title} page={page} pinned={pinned} />
      {page === 1 ? <FinalsPage /> : <InitialsPage />}
    </VStack>
  )
  const body = (
    <VStack
      spacing={0}
      padding={{ top: u(PAD_TOP), bottom: u(PAD_BOTTOM) }}
      frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "top" }}
    >
      {column}
    </VStack>
  )
  return (
    <VStack spacing={0} frame={{ maxWidth: "infinity", maxHeight: "infinity" }} widgetBackground={T.bg}>
      {S.tapAnywhere && !pinned
        ? <Button intent={FlipPageIntent("next")} buttonStyle="plain">{body}</Button>
        : body}
    </VStack>
  )
}

function main() {
  S = getSettings()
  T = makeTheme(S.theme)
  const family = String(Widget.family)
  if (!SUPPORTED_FAMILIES.includes(family)) {
    Widget.present(<UnsupportedView />)
    return
  }

  const pinned = pinnedPageOf(Widget.parameter)
  const page = pinned ?? loadPage()
  const spec = pageSpec(page, S.showExamples)
  const size = widgetSize(family, Widget.displaySize)
  u = scaler(fitScale(size, spec) * S.fontScale)

  Widget.present(<CardView page={page} pinned={pinned !== null} />)
}

main()
