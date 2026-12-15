// 捷徑入口（不開畫面）：主站簽到、公會簽到、動畫瘋答題、廣告雙倍，結果以文字回傳並發通知。
// 捷徑：Scripting 的「執行腳本」動作選 Baha Check。輸入文字 silent 或「靜音」時不發通知。
// 小工具故障時可以用「捷徑」的個人自動化每天定時執行。
import { Intent, Script, Widget } from "scripting"
import { hasCredentials, messageOf } from "./src/baha"
import { runForShortcut, summaryOf } from "./src/extras"

function quiet(): boolean {
  const param: any = Intent.shortcutParameter
  const texts = [
    ...(Intent.textsParameter ?? []),
    param && typeof param.value === "string" ? param.value : "",
  ]
  return texts.some((text) => /silent|靜音/i.test(String(text)))
}

async function run() {
  let text: string
  try {
    const state = await runForShortcut()
    text = summaryOf(state, hasCredentials())
  } catch (error) {
    text = `Baha Check 執行失敗：${messageOf(error)}`
  }
  try { Widget.reloadAll() } catch (_) {}
  if (!quiet()) {
    try { await Notification.schedule({ title: "Baha Check", body: text }) } catch (_) {}
  }
  Script.exit(Intent.text(text))
}

run()
