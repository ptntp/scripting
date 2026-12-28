// 捷徑入口（不開畫面）：Scripting 的「執行腳本」動作選 NetDash。
// - 輸入 Wi-Fi 名稱，或原版的 JSON：記下目前的 Wi-Fi 名稱。
// - 沒有輸入：檢測一次，把診斷報告以文字回傳。
import { Intent, Script } from "scripting"
import { parseShortcut, refresh, report, saveShortcut } from "./src/netdash"

async function run(): Promise<string> {
  const parameter: any = Intent.shortcutParameter
  const input = parameter?.value ?? Intent.textsParameter?.[0]
  if (input === undefined || input === null || input === "") return report(await refresh())
  const info = parseShortcut(input)
  if (!info) return "NetDash 看不懂捷徑傳來的內容，請傳 Wi-Fi 名稱或 JSON"
  saveShortcut(info)
  return info.type === "cell" ? "已記錄：行動網路" : `已記錄：${info.ssid || info.localIP || "網路狀態"}`
}

run()
  .catch((error) => `NetDash 執行失敗：${error?.message ?? error}`)
  .then((text) => Script.exit(Intent.text(text)))
