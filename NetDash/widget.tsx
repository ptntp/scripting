// 小型：大字延遲、狀態、波形與檢查進度。
// 中型：Dot Deck（詳細資訊）或 Dot Count（大字延遲），在 App 設定或用小工具參數 deck／count 指定。
// 大型：IP 與波形、網路資訊、檢查項目。
import { Text, VStack, Widget } from "scripting"
import { THEMES } from "./src/dots"
import { RELOAD_EVERY, cachedSnapshot, getSettings, refresh, withParameter } from "./src/netdash"
import { buildScene, kindOf } from "./src/scenes"
import { SceneView } from "./src/view"

const FILL = { maxWidth: "infinity", maxHeight: "infinity" } as const
const HOME_FAMILIES = ["systemSmall", "systemMedium", "systemLarge", "systemExtraLarge"]

// 拿不到 Widget.displaySize 時的備用尺寸（iPhone 6.1 吋）
const FALLBACK_SIZE: Record<string, { width: number; height: number }> = {
  systemSmall: { width: 158, height: 158 },
  systemMedium: { width: 338, height: 158 },
  systemLarge: { width: 338, height: 354 },
  systemExtraLarge: { width: 715, height: 354 },
}

function sizeOf(family: string): { width: number; height: number } {
  const size = Widget.displaySize
  return size && size.width > 0 && size.height > 0 ? { width: size.width, height: size.height } : FALLBACK_SIZE[family]
}

function timeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([promise, new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))])
}

async function main() {
  const family = String(Widget.family ?? "systemMedium")
  if (!HOME_FAMILIES.includes(family)) {
    Widget.present(<Text>NetDash 請用主畫面小工具</Text>)
    return
  }
  const settings = withParameter(getSettings(), Widget.parameter)
  const theme = THEMES[settings.theme]
  const snapshot = (await timeout(refresh().catch(() => null), 20_000)) ?? cachedSnapshot()
  const scene = buildScene(kindOf(family, settings), snapshot, settings)
  Widget.present(
    <VStack spacing={0} frame={FILL} widgetBackground={theme.chassis as any} widgetURL={settings.tapUrl || undefined}>
      <SceneView scene={scene} theme={theme} size={sizeOf(family)} />
    </VStack>,
    { reloadPolicy: { policy: "after", date: new Date(Date.now() + RELOAD_EVERY) } },
  )
}

main()
