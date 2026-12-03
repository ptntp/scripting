// 分享表單／捷徑入口：把分享進來的網址縮短成 Linkila 短網址，拷貝到剪貼板並發通知。
// 輸入順序：分享的網址 → 分享的文字 → 捷徑參數 → 剪貼簿（前面都沒有才讀剪貼簿，避免每次跳貼上提示）。
// 設定裡勾了 2 個以上網域時，先跳選單選網域；結果也會回傳給捷徑（文字）。
import { Intent, Script } from "scripting"
import { cleanSummary, displayURL, domainChoices, getSettings, messageOf, normalizeSlug, pickInputURL, shorten } from "./src/linkila"

async function notify(title: string, body: string) {
  try { await Notification.schedule({ title, body }) } catch (_) {}
}

/** 勾了多個網域時跳選單；按取消回傳 null（不建立）。 */
async function pickDomain(choices: string[], url: string): Promise<string | null> {
  if (choices.length < 2) return choices[0] ?? ""
  const index = await Dialog.actionSheet({
    title: "選擇短網址網域",
    message: displayURL(url).slice(0, 80),
    cancelButton: true,
    actions: choices.map((name) => ({ label: name })),
  })
  return index == null || index < 0 ? null : choices[index] ?? null
}

/** 詢問自訂短碼；按取消回傳 null（不建立），留空回傳 ""（隨機產生）。 */
async function askSlug(): Promise<string | null> {
  for (let i = 0; i < 3; i++) {
    const input = await Dialog.prompt({
      title: "自訂短碼",
      message: "留空就由 Linkila 隨機產生",
      placeholder: "例如 powerz",
      confirmLabel: "建立",
      cancelLabel: "取消",
    })
    if (input == null) return null
    const slug = normalizeSlug(input)
    if (slug !== null) return slug
    await Dialog.alert({ title: "短碼格式不對", message: "只能用英文、數字和 . _ ~ -" })
  }
  return null
}

async function run() {
  try {
    let input = pickInputURL({
      urls: Intent.urlsParameter,
      texts: Intent.textsParameter,
      shortcut: Intent.shortcutParameter as any,
    })
    if (!input) {
      const clipboard = await Pasteboard.getString().catch(() => null)
      input = pickInputURL({ clipboard })
    }
    if (!input) {
      await notify("Linkila 短網址", "找不到網址：請分享一個網頁，或先拷貝網址再執行")
      Script.exit()
      return
    }

    const settings = getSettings()
    const domain = await pickDomain(domainChoices(settings), input)
    if (domain === null) {
      Script.exit()
      return
    }

    let slug = ""
    if (settings.askSlug) {
      const answer = await askSlug()
      if (answer === null) {
        Script.exit()
        return
      }
      slug = answer
    }

    const result = await shorten(input, { slug, domain, settings })
    await Pasteboard.setString(result.shortUrl)
    const detail = result.title || displayURL(result.target)
    const summary = cleanSummary(result)
    const cleaned = summary ? `（${summary}）` : ""
    await notify("短網址已拷貝", `${displayURL(result.shortUrl)}\n${detail}${cleaned}`)
    Script.exit(Intent.text(result.shortUrl))
  } catch (error) {
    await notify("Linkila 短網址失敗", messageOf(error))
    Script.exit()
  }
}

run()
