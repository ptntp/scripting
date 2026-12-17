// 捷徑入口（不開畫面）：送出今天的簽到，結果以文字回傳並發通知。
// 捷徑：Scripting 的「執行腳本」動作選 MOZE Check。輸入文字 silent 或「靜音」時不發通知。
// 可以用「捷徑」的個人自動化每天定時執行。今天已簽過再執行也不會出錯。
import { Intent, Script, Widget } from "scripting"
import { hasCredentials, messageOf, runCheckIn, summaryOf } from "./src/moze"

function quiet(): boolean {
  const param: any = Intent.shortcutParameter
  const texts = [
    ...(Intent.textsParameter ?? []),
    param && typeof param.value === "string" ? param.value : "",
  ]
  return texts.some((text) => /silent|靜音/i.test(String(text)))
}

async function run() {
  const startedAt = Date.now()
  const configured = hasCredentials()
  let text: string
  try {
    const state = configured ? await runCheckIn(startedAt) : null
    text = summaryOf(state, configured, startedAt)
  } catch (error) {
    text = `MOZE Check 執行失敗：${messageOf(error)}`
  }
  try { Widget.reloadAll() } catch (_) {}
  if (!quiet()) {
    try { await Notification.schedule({ title: "MOZE Check", body: text }) } catch (_) {}
  }
  Script.exit(Intent.text(text))
}

run()
