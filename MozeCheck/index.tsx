// App 頁面：貼上 MOZE 的請求標頭（只存在本機 Keychain）、查看今日狀態、手動簽到、預覽小工具。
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
  Widget,
  useEffect,
  useState,
} from "scripting"
import type { DayState } from "./src/moze"
import {
  clearAll,
  getSavedInfo,
  getState,
  localDate,
  messageOf,
  parseHeaders,
  rewardText,
  runCheckIn,
  saveCredentials,
} from "./src/moze"

const GREEN = "#2EB872"
const ORANGE = "#FF8A00"
const RED = "#FF5A5F"

function Row({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <HStack>
      <Text>{label}</Text>
      <Spacer />
      <Text fontWeight="semibold" foregroundStyle={color ?? "secondaryLabel"}>{value || "—"}</Text>
    </HStack>
  )
}

function timeLabel(ts: number): string {
  if (!ts) return "—"
  const d = new Date(ts)
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function statusRow(state: DayState | null): { text: string; color: string } {
  if (!state || state.date !== localDate()) return { text: "尚未檢查", color: "secondaryLabel" }
  if (state.signed) return { text: "已簽到", color: GREEN }
  if (state.error) return { text: "失敗", color: RED }
  return { text: "尚未簽到", color: ORANGE }
}

function App({ autoRun }: { autoRun?: boolean }) {
  const dismiss = Navigation.useDismiss()
  const [info, setInfo] = useState(getSavedInfo())
  const [state, setState] = useState<DayState | null>(getState())
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState("")
  const [session, setSession] = useState("")
  const [uuid, setUuid] = useState("")

  const configured = !!info.session && !!info.uuid
  // 今天的狀態（昨天的不算）
  const cur = state && state.date === localDate() ? state : null

  async function checkIn() {
    if (busy) return
    setBusy(true)
    setNotice("")
    try {
      const next = await runCheckIn()
      setState(next)
      Widget.reloadAll()
    } finally {
      setBusy(false)
    }
  }

  // 用網址 action=run 打開時，自動簽到一次
  useEffect(() => {
    if (!autoRun) return
    if (configured) checkIn()
    else setNotice("請先貼上 MOZE 的請求標頭")
  }, [])

  function afterSave(message: string) {
    setInfo(getSavedInfo())
    setState(getState())
    setNotice(message)
    Widget.reloadAll()
  }

  async function pasteHeaders() {
    const text = await Pasteboard.getString().catch(() => null)
    if (!text) {
      setNotice("剪貼簿沒有文字")
      return
    }
    const found = parseHeaders(text)
    const names = [
      found.sessionToken ? "session-token" : "",
      found.uuid ? "uuid" : "",
      found.identityToken ? "identity-token" : "",
      found.userAgent ? "user-agent" : "",
    ].filter(Boolean)
    if (!names.length) {
      setNotice("剪貼簿裡找不到 MOZE 的請求標頭")
      return
    }
    try {
      saveCredentials(found)
      afterSave(`已讀取 ${names.join("、")}，儲存在本機 Keychain`)
    } catch (error) {
      setNotice(messageOf(error))
    }
  }

  function saveManual() {
    try {
      saveCredentials({ sessionToken: session, uuid })
      setSession("")
      setUuid("")
      afterSave("已儲存在本機 Keychain")
    } catch (error) {
      setNotice(messageOf(error))
    }
  }

  async function clearEverything() {
    const ok = await Dialog.confirm({ title: "清除所有資料？", message: "會刪除本機儲存的 session-token、uuid、identity-token 與簽到狀態。" })
    if (!ok) return
    clearAll()
    afterSave("已清除")
  }

  const status = statusRow(state)

  return (
    <NavigationStack>
      <List
        navigationTitle="MOZE Check"
        navigationBarTitleDisplayMode="inline"
        toolbar={{ cancellationAction: <Button title="完成" action={dismiss} /> }}
      >
        <Section header={<Text>今日狀態</Text>} footer={notice ? <Text>{notice}</Text> : undefined}>
          <Row label="今日" value={status.text} color={status.color} />
          {cur?.signed ? <Row label="連續簽到" value={`${cur.streak} 天`} /> : null}
          {state && state.longest ? <Row label="最長連續" value={`${state.longest} 天`} /> : null}
          {state ? <Row label="星星餘額" value={`${state.stars} 顆`} /> : null}
          {cur && cur.granted > 0 ? <Row label="今天獲得" value={`${cur.granted} 顆星`} color={GREEN} /> : null}
          {cur?.signed ? <Row label="下次獎勵" value={rewardText(cur)} /> : null}
          {cur && cur.pending > 0 ? <Row label="待領獎勵" value={`${cur.pending} 項（開 MOZE 領取）`} color={RED} /> : null}
          {state?.error && !state.signed ? <Text font="caption" foregroundStyle={RED}>{state.error}</Text> : null}
          <Row label="最後檢查" value={state ? timeLabel(state.checkedAt) : "—"} />
          <Button
            title={busy ? "簽到中…" : "立即簽到"}
            systemImage="checkmark.circle"
            disabled={!configured || busy}
            action={checkIn}
          />
        </Section>

        <Section
          header={<Text>MOZE 憑證</Text>}
          footer={<Text>用 Surge 抓 sync.moze.app 的請求（打開 MOZE 的簽到頁就會出現），在請求詳情拷貝「請求標頭」，回來按上面的按鈕。也可以貼 cURL 或 Surge 匯出的 model.json 內容。只存在這支 iPhone 的 Keychain。</Text>}
        >
          <Row label="session-token" value={info.session ? `已儲存（${info.session}）` : "未設定"} color={info.session ? GREEN : ORANGE} />
          <Row label="uuid" value={info.uuid ? `${info.uuid.slice(0, 8)}…` : "未設定"} color={info.uuid ? GREEN : ORANGE} />
          <Row label="identity-token" value={info.hasIdentity ? "已儲存" : "未設定（選填）"} />
          <Button title="從剪貼簿貼上請求標頭" systemImage="doc.on.clipboard" action={pasteHeaders} />
        </Section>

        <Section header={<Text>手動輸入</Text>} footer={<Text>只想換掉其中一項時使用，留空的欄位沿用原值。</Text>}>
          <SecureField title="session-token" prompt="64 碼英數字" value={session} onChanged={setSession} />
          <TextField title="uuid" prompt="XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX" value={uuid} onChanged={setUuid} />
          <Button title="儲存" systemImage="lock" disabled={!session.trim() && !uuid.trim()} action={saveManual} />
        </Section>

        <Section
          header={<Text>小工具與捷徑</Text>}
          footer={<Text>主畫面加入 Scripting 小工具並選擇本腳本：每次更新時今天還沒簽到就自動簽到，點小工具可立即簽到。也可以在「捷徑」新增每天定時的自動化，加入 Scripting 的「執行腳本」選 MOZE Check。</Text>}
        >
          <Button title="預覽小型" systemImage="square" action={() => Widget.preview({ family: "systemSmall" })} />
          <Button title="預覽中型" systemImage="rectangle" action={() => Widget.preview({ family: "systemMedium" })} />
        </Section>

        <Section>
          <Button title="清除所有本機資料" role="destructive" action={clearEverything} />
        </Section>
      </List>
    </NavigationStack>
  )
}

async function main() {
  // scripting://run/MOZE%20Check?action=run：打開後自動簽到（捷徑的「打開 URL」可用）
  const autoRun = String(Script.queryParameters?.action ?? "") === "run"
  await Navigation.present({ element: <App autoRun={autoRun} /> })
  Script.exit()
}

main()
