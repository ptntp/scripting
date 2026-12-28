// App 頁面：檢測結果、測速、家中基準、事件記錄、外觀與通知設定、小工具預覽。
import {
  Button,
  HStack,
  List,
  Navigation,
  NavigationStack,
  Picker,
  Script,
  Section,
  Spacer,
  Text,
  TextField,
  Toggle,
  VStack,
  Widget,
  useEffect,
  useState,
} from "scripting"
import type { CheckStatus, LayoutKey, Settings, Snapshot } from "./src/netdash"
import {
  ageText,
  cachedSnapshot,
  checkLabel,
  checkText,
  clearAll,
  dateClock,
  getBaseline,
  getEvents,
  getSettings,
  getShortcut,
  ispOf,
  levelText,
  netText,
  placeText,
  refresh,
  report,
  saveBaseline,
  saveSettings,
  speedTest,
} from "./src/netdash"
import type { ThemeKey } from "./src/dots"

const GREEN = "#2EB872"
const ORANGE = "#FF8A00"
const RED = "#FF3B30"
const STATUS_COLOR: Record<CheckStatus, string> = { ok: GREEN, warn: ORANGE, fail: RED }

function Row({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <HStack>
      <Text>{label}</Text>
      <Spacer />
      <Text foregroundStyle={(color ?? "secondaryLabel") as any} multilineTextAlignment="trailing">{value || "—"}</Text>
    </HStack>
  )
}

function App() {
  const dismiss = Navigation.useDismiss()
  const [snap, setSnap] = useState<Snapshot>(cachedSnapshot())
  const [checked, setChecked] = useState(false)
  const [settings, setSettings] = useState<Settings>(getSettings())
  const [events, setEvents] = useState(getEvents())
  const [baseline, setBaseline] = useState(getBaseline())
  const [busy, setBusy] = useState("")
  const [notice, setNotice] = useState("")

  async function detect() {
    setBusy("detect")
    try {
      setSnap(await refresh())
      setEvents(getEvents())
    } catch (error) {
      setNotice(`檢測失敗：${String((error as any)?.message ?? error)}`)
    } finally {
      setChecked(true)
      setBusy("")
    }
  }

  useEffect(() => { detect() }, [])

  function update(patch: Partial<Settings>) {
    setSettings(saveSettings(patch))
    Widget.reloadAll()
  }

  async function runSpeed() {
    setBusy("speed")
    setNotice("")
    const result = await speedTest()
    setBusy("")
    setNotice(result ? `測速完成：${result.mbps} Mbps` : "測速失敗或逾時")
    if (!result) return
    setSnap((current) => ({ ...current, speed: result }))
    setEvents(getEvents())
    Widget.reloadAll()
  }

  const d = snap.reading
  const a = snap.analysis
  const fresh = checked && !!d && !d.cached

  async function setHome() {
    if (!d || !a || !fresh) return
    const warning = a.vpnOn ? "\n\n目前偵測到 VPN，建議先關閉再設定，否則之後的判斷會不準。" : ""
    const ok = await Dialog.confirm({
      title: "把目前的網路設為家中基準？",
      message: `${d.org || d.asn || "業者不明"}\n${placeText(d)}\nDNS：${d.dnsOrg || "?"}${warning}`,
    })
    if (!ok) return
    setBaseline(saveBaseline(d, a))
    setNotice("已儲存家中基準")
    await detect()
    Widget.reloadAll()
  }

  async function copyReport() {
    await Pasteboard.setString(report(snap))
    setNotice("已拷貝診斷報告（內含 IP 與位置，分享前請先遮蔽）")
  }

  async function reset() {
    const ok = await Dialog.confirm({ title: "清除所有資料？", message: "會刪除延遲記錄、家中基準、Wi-Fi 名稱、測速、事件記錄與設定。" })
    if (!ok) return
    clearAll()
    setSettings(getSettings())
    setBaseline(null)
    setEvents([])
    setSnap(cachedSnapshot())
    setNotice("已清除")
    Widget.reloadAll()
  }

  const preview = (family: string, layout: LayoutKey = settings.layout) =>
    Widget.preview({ family: family as any, parameters: { options: { [layout]: layout }, default: layout } })

  const levelColor = a?.level === "SAFE" ? GREEN : a?.level === "RISK" ? RED : ORANGE
  const now = Date.now()

  return (
    <NavigationStack>
      <List
        navigationTitle="NetDash"
        navigationBarTitleDisplayMode="inline"
        toolbar={{ cancellationAction: <Button title="完成" action={dismiss} /> }}
      >
        <Section
          header={<Text>目前網路</Text>}
          footer={<Text>{notice || "VPN 狀態是依出口業者、家中基準與捷徑推測的，不能當作流量都有走 VPN 的保證。"}</Text>}
        >
          {d && a ? [
            <Row key="level" label="狀態" value={checked ? levelText(a.level) : "檢測中…（先顯示上次資料）"} color={checked ? levelColor : undefined} />,
            <Row key="vpn" label="VPN" value={a.vpnOn ? `開啟（${a.vpnWhy.join("、")}）` : "未偵測到"} />,
            <Row key="ip" label="公網 IP" value={d.ip} />,
            d.v6 && d.v6 !== d.ip ? <Row key="v6" label="IPv6" value={d.v6} /> : null,
            <Row key="isp" label="業者" value={[ispOf(d.org), d.asn].filter(Boolean).join("・")} />,
            <Row key="place" label="位置" value={placeText(d)} />,
            <Row key="dns" label="DNS" value={[d.dnsIp, ispOf(d.dnsOrg)].filter(Boolean).join("・")} />,
            <Row key="net" label="連線" value={[netText(a), a.lan].filter(Boolean).join("・")} />,
            <Row key="lat" label="延遲" value={!checked ? "—" : d.latency === null ? "連不上" : `${d.latency} ms（平均 ${a.stats.avg}、抖動 ${a.stats.jitter}）`} />,
            <Row key="colo" label="Cloudflare 節點" value={[d.colo, d.tls, d.http].filter(Boolean).join("・")} />,
            <Row key="time" label="資料時間" value={dateClock(d.ts)} />,
          ] : <Text foregroundStyle="secondaryLabel">{busy ? "檢測中…" : snap.portal === false ? "這個網路可能需要先登入" : "離線，沒有可用的資料"}</Text>}
          <Button title={busy === "detect" ? "檢測中…" : "重新檢測"} systemImage="arrow.clockwise" disabled={!!busy} action={detect} />
          <Button title="拷貝診斷報告" systemImage="doc.on.doc" disabled={!d} action={copyReport} />
        </Section>

        {a && checked ? (
          <Section header={<Text>檢查項目</Text>}>
            {a.checks.map((check) => (
              <Row key={check.name} label={checkLabel(check)} value={checkText(check)} color={STATUS_COLOR[check.status]} />
            ))}
          </Section>
        ) : null}

        <Section
          header={<Text>測速</Text>}
          footer={<Text>從 Cloudflare 下載約 5 MB。小工具更新時不會自動測速。</Text>}
        >
          <Row label="上次結果" value={snap.speed ? `${snap.speed.mbps} Mbps・${ageText(now - snap.speed.ts)}` : "沒有記錄"} />
          <Button title={busy === "speed" ? "測速中…" : "開始測速"} systemImage="speedometer" disabled={!!busy} action={runSpeed} />
        </Section>

        <Section
          header={<Text>家中基準</Text>}
          footer={<Text>在家連 Wi-Fi、關閉 VPN 時設定。之後出口業者或國家不同時，就能判斷 VPN 是否開啟、DNS 是否洩漏。</Text>}
        >
          {baseline ? [
            <Row key="asn" label="業者" value={[baseline.asn, baseline.country].filter(Boolean).join("・")} />,
            <Row key="dns" label="DNS" value={ispOf(baseline.dnsOrg)} />,
            <Row key="ssid" label="Wi-Fi" value={baseline.ssid} />,
            <Row key="ts" label="設定時間" value={dateClock(baseline.ts)} />,
          ] : <Text foregroundStyle="secondaryLabel">尚未設定</Text>}
          <Button title="把目前的網路設為基準" systemImage="house" disabled={!!busy || !fresh} action={setHome} />
        </Section>

        <Section
          header={<Text>外觀</Text>}
          footer={<Text>小工具參數可以個別指定：deck 或 count（中型版面）、vermilion、mono 或 matrix（配色），例如「count mono」。</Text>}
        >
          <Picker title="配色" value={settings.theme} onChanged={(theme: string) => update({ theme: theme as ThemeKey })}>
            <Text tag="vermilion">Vermilion（朱紅）</Text>
            <Text tag="mono">Mono（黑白）</Text>
            <Text tag="matrix">Matrix（綠色）</Text>
          </Picker>
          <Picker title="中型版面" value={settings.layout} onChanged={(layout: string) => update({ layout: layout as LayoutKey })}>
            <Text tag="deck">Dot Deck（詳細資訊）</Text>
            <Text tag="count">Dot Count（大字延遲）</Text>
          </Picker>
          <TextField title="點小工具開啟的網址" prompt="留空＝開啟 NetDash" value={settings.tapUrl}
            onChanged={(tapUrl) => setSettings(saveSettings({ tapUrl }))} />
        </Section>

        <Section header={<Text>預覽</Text>}>
          <Button title="小型" systemImage="square" action={() => preview("systemSmall")} />
          <Button title="中型（Dot Deck）" systemImage="rectangle" action={() => preview("systemMedium", "deck")} />
          <Button title="中型（Dot Count）" systemImage="rectangle" action={() => preview("systemMedium", "count")} />
          <Button title="大型" systemImage="rectangle.portrait" action={() => preview("systemLarge")} />
        </Section>

        <Section header={<Text>通知</Text>} footer={<Text>同一種通知 15 分鐘內只發一次，需要允許 Scripting 傳送通知。</Text>}>
          <Toggle title="VPN 中斷" value={settings.alertVpnDrop} onChanged={(v) => update({ alertVpnDrop: v })} />
          <Toggle title="VPN 的 IP 變更" value={settings.alertIpChange} onChanged={(v) => update({ alertIpChange: v })} />
          <Toggle title="Wi-Fi 登入頁" value={settings.alertPortal} onChanged={(v) => update({ alertPortal: v })} />
        </Section>

        <Section
          header={<Text>Wi-Fi 名稱（選用）</Text>}
          footer={<Text>{"iOS 不讓腳本直接讀 Wi-Fi 名稱，要用捷徑傳入：\n1. 捷徑 → 自動化 → Wi-Fi，選「加入」與「立即執行」。\n2. 加入「取得網路詳細資訊」，選 Wi-Fi 的「網路名稱」。\n3. 加入 Scripting 的「執行腳本」，選 NetDash，把網路名稱當輸入。\n區網 IP 與連線類型會自動偵測，不用另外設定。"}</Text>}
        >
          <Row label="目前記錄" value={getShortcut()?.ssid ?? ""} />
        </Section>

        <Section header={<Text>事件記錄</Text>}>
          {events.length ? events.slice(0, 15).map((event) => (
            <VStack key={`${event.ts}${event.type}`} alignment="leading" spacing={2}>
              <HStack>
                <Text>{event.type}</Text>
                <Spacer />
                <Text font="caption" foregroundStyle="secondaryLabel">{dateClock(event.ts)}</Text>
              </HStack>
              <Text font="caption" foregroundStyle="secondaryLabel">{event.detail}</Text>
            </VStack>
          )) : <Text foregroundStyle="secondaryLabel">還沒有事件</Text>}
        </Section>

        <Section>
          <Button title="清除所有本機資料" role="destructive" action={reset} />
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
