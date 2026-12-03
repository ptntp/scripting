// App 頁面：設定 API 金鑰（只存在本機 Keychain）、勾選分享時可選的網域與其他選項，
// 手動縮短網址，查看最近建立的短網址（點一下拷貝）。
// 平常從 Safari 等 App 的「分享」使用，入口在 intent.tsx。
import {
  Button,
  HStack,
  List,
  Navigation,
  NavigationStack,
  Script,
  SecureField,
  Section,
  Spacer,
  Text,
  TextField,
  Toggle,
  VStack,
  useEffect,
  useState,
} from "scripting"
import type { Domain, Settings, ShortLink } from "./src/linkila"
import {
  autoDomain,
  cleanSummary,
  clearAll,
  clearHistory,
  displayURL,
  domainChoices,
  extractFirstURL,
  fmtTime,
  getCachedDomains,
  getHistory,
  getSettings,
  hasKey,
  listDomains,
  messageOf,
  normalizeSlug,
  saveKey,
  saveSettings,
  shorten,
  toggleDomain,
} from "./src/linkila"

const GREEN = "#2EB872"
const RED = "#FF5A5F"
const BLUE = "#3B82F6"

function LinkRow({ link, now, onCopy }: { link: ShortLink; now: number; onCopy: (link: ShortLink) => void }) {
  return (
    <Button action={() => onCopy(link)} buttonStyle="plain">
      <VStack alignment="leading" spacing={2}>
        <HStack>
          <Text fontWeight="semibold" foregroundStyle={BLUE}>{displayURL(link.shortUrl)}</Text>
          <Spacer />
          <Text font="caption" foregroundStyle="secondaryLabel">{fmtTime(link.createdAt, now)}</Text>
        </HStack>
        <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>
          {link.title || displayURL(link.target)}
        </Text>
      </VStack>
    </Button>
  )
}

function App() {
  const dismiss = Navigation.useDismiss()
  const [configured, setConfigured] = useState(hasKey())
  const [settings, setSettings] = useState<Settings>(getSettings())
  const [domains, setDomains] = useState<Domain[]>(getCachedDomains())
  const [history, setHistory] = useState<ShortLink[]>(getHistory())
  const [key, setKey] = useState("")
  const [url, setUrl] = useState("")
  const [slug, setSlug] = useState("")
  const [manualDomain, setManualDomain] = useState("")
  const [busy, setBusy] = useState("")
  const [notice, setNotice] = useState("")
  const [error, setError] = useState("")

  function update(patch: Partial<Settings>) {
    setSettings(saveSettings(patch))
  }

  async function refreshDomains() {
    setBusy("domains")
    setError("")
    try {
      setDomains(await listDomains())
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setBusy("")
    }
  }

  useEffect(() => {
    if (configured && !domains.length) refreshDomains()
  }, [])

  async function copy(link: ShortLink) {
    await Pasteboard.setString(link.shortUrl)
    setNotice(`已拷貝 ${displayURL(link.shortUrl)}`)
  }

  async function pasteFromClipboard() {
    const text = await Pasteboard.getString().catch(() => null)
    const found = extractFirstURL(text)
    if (found) setUrl(found)
    else setNotice("剪貼簿裡沒有網址")
  }

  async function create() {
    const s = normalizeSlug(slug)
    if (s === null) {
      setError("短碼只能用英文、數字和 . _ ~ -")
      return
    }
    setBusy("create")
    setError("")
    setNotice("")
    try {
      const result = await shorten(url.trim(), { slug: s, domain: chosenDomain, settings })
      await Pasteboard.setString(result.shortUrl)
      setHistory(getHistory())
      setUrl("")
      setSlug("")
      const summary = cleanSummary(result)
      const cleaned = summary ? `，${summary}` : ""
      setNotice(`已建立並拷貝 ${displayURL(result.shortUrl)}${cleaned}`)
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setBusy("")
    }
  }

  function save() {
    if (!saveKey(key)) {
      setError("金鑰格式不對，請重新複製一次")
      return
    }
    setKey("")
    setConfigured(true)
    setDomains([])
    setNotice("已儲存在本機 Keychain")
    refreshDomains()
  }

  async function clearRecent() {
    const ok = await Dialog.confirm({ title: "清除最近的短網址？", message: "只會清除這支 iPhone 上的紀錄，Linkila 上的連結不受影響。" })
    if (!ok) return
    clearHistory()
    setHistory([])
  }

  async function clearEverything() {
    const ok = await Dialog.confirm({ title: "清除所有資料？", message: "會刪除本機儲存的 API 金鑰、設定、網域快取與最近的短網址。" })
    if (!ok) return
    clearAll()
    setConfigured(false)
    setSettings(getSettings())
    setDomains([])
    setHistory([])
    setNotice("已清除")
  }

  const now = Date.now()
  const auto = autoDomain(domains) || "Linkila 預設網域"
  const choices = domainChoices(settings, domains)
  const chosenDomain = choices.includes(manualDomain) ? manualDomain : choices[0] ?? ""
  const footer = [error, notice].filter(Boolean).join("\n")

  return (
    <NavigationStack>
      <List
        navigationTitle="Linkila 短網址"
        navigationBarTitleDisplayMode="inline"
        toolbar={{ cancellationAction: <Button title="完成" action={dismiss} /> }}
      >
        <Section
          header={<Text>縮短網址</Text>}
          footer={footer ? <Text foregroundStyle={error ? RED : GREEN}>{footer}</Text> : undefined}
        >
          <TextField title="網址" prompt="https://…" value={url} onChanged={setUrl}
            autocorrectionDisabled textInputAutocapitalization="never" />
          <TextField title="自訂短碼" prompt="選填，留空隨機產生" value={slug} onChanged={setSlug}
            autocorrectionDisabled textInputAutocapitalization="never" />
          {choices.length > 1
            ? choices.map((name) => (
                <Button
                  key={`use-${name}`}
                  title={`用 ${name}`}
                  systemImage={name === chosenDomain ? "largecircle.fill.circle" : "circle"}
                  disabled={!!busy}
                  action={() => setManualDomain(name)}
                />
              ))
            : null}
          <Button title="從剪貼簿貼上" systemImage="doc.on.clipboard" disabled={!!busy} action={pasteFromClipboard} />
          <Button
            title={busy === "create" ? "建立中…" : "縮短並拷貝"}
            systemImage="link.badge.plus"
            disabled={!configured || !!busy || !url.trim()}
            action={create}
          />
        </Section>

        <Section
          header={<Text>最近的短網址</Text>}
          footer={<Text>點一下拷貝短網址。紀錄只存在這支 iPhone，最多 30 筆。</Text>}
        >
          {history.length
            ? history.map((link) => <LinkRow key={link.shortUrl} link={link} now={now} onCopy={copy} />)
            : <Text foregroundStyle="secondaryLabel">還沒有紀錄</Text>}
          {history.length ? <Button title="清除紀錄" role="destructive" action={clearRecent} /> : null}
        </Section>

        <Section
          header={<Text>分享時可選的網域</Text>}
          footer={
            <Text>
              {`勾 2 個以上，分享時會跳選單讓你挑；只勾 1 個就直接用；都不勾就自動選（目前是 ${auto}）。選單依這裡的順序排列，自訂網域在前。`}
            </Text>
          }
        >
          {domains.length
            ? domains.map((d) => (
                <Button
                  key={d.name}
                  title={`${d.name}${d.builtIn ? "（內建）" : ""}${d.verified ? "" : "（未驗證）"}`}
                  systemImage={settings.domains.includes(d.name) ? "checkmark.square.fill" : "square"}
                  action={() => update({ domains: toggleDomain(settings.domains, d.name) })}
                />
              ))
            : <Text foregroundStyle="secondaryLabel">{configured ? "還沒讀到網域，按下方重新讀取" : "貼上 API 金鑰後會自動讀取"}</Text>}
          {domains.length
            ? settings.domains
                .filter((name) => !domains.some((d) => d.name === name))
                .map((name) => (
                  <Button
                    key={`gone-${name}`}
                    title={`${name}（帳號裡找不到，點一下取消勾選）`}
                    systemImage="checkmark.square.fill"
                    action={() => update({ domains: toggleDomain(settings.domains, name) })}
                  />
                ))
            : null}
          <Button
            title={busy === "domains" ? "讀取中…" : "重新讀取網域"}
            systemImage="arrow.clockwise"
            disabled={!configured || !!busy}
            action={refreshDomains}
          />
        </Section>

        <Section
          header={<Text>選項</Text>}
          footer={<Text>去除追蹤碼沿用 CleanURL：先還原 Facebook／Threads 的分享連結（需要連網），再移除 utm_、fbclid、si 等參數；# 之後的內容會保留。網頁標題抓不到時一樣會建立短網址。</Text>}
        >
          <Toggle title="縮短前清理網址（去除追蹤碼）" value={settings.clean} onChanged={(v) => update({ clean: v })} />
          <Toggle title="抓網頁標題當連結標題" value={settings.fetchTitle} onChanged={(v) => update({ fetchTitle: v })} />
          <Toggle title="分享時詢問自訂短碼" value={settings.askSlug} onChanged={(v) => update({ askSlug: v })} />
        </Section>

        <Section
          header={<Text>API 金鑰</Text>}
          footer={<Text>到 Linkila 後台建立 API 金鑰後貼到這裡。金鑰只存在這支 iPhone 的 Keychain，不會上傳或寫進 GitHub。</Text>}
        >
          <SecureField
            title="API 金鑰"
            prompt={configured ? "已儲存（貼上新的會取代）" : "貼上 Linkila API 金鑰"}
            value={key}
            onChanged={setKey}
          />
          <Button title="儲存" systemImage="lock" disabled={!key.trim()} action={save} />
        </Section>

        <Section
          header={<Text>分享表單</Text>}
          footer={<Text>第一次使用：在 Scripting 編輯器點上方的腳本名稱，打開 Intent 設定（Intent Settings），勾選 URL 與 Text。之後在 Safari 按「分享」→ Scripting → Linkila Short，短網址會自動拷貝並跳通知。</Text>}
        >
          <Text foregroundStyle={configured ? GREEN : "secondaryLabel"}>
            {configured ? "已設定金鑰，可以從分享表單使用" : "請先在上方貼上 API 金鑰"}
          </Text>
        </Section>

        <Section>
          <Button title="清除所有本機資料" role="destructive" action={clearEverything} />
        </Section>
      </List>
    </NavigationStack>
  )
}

async function main() {
  await Navigation.present({ element: <App /> })
  Script.exit()
}

main()
