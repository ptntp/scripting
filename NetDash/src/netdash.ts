// NetDash 核心：網路探測、VPN 判斷、檢查項目、事件與通知、測速、本機資料。
// 改寫自 Nagarjun04/NetDash v3.0.0（Scriptable）。所有資料只存在本機。
// 這個檔案不 import "scripting"，方便在 Node 直接測試。
//
// 使用的服務：
// - cloudflare.com/cdn-cgi/trace：公網 IP、節點、TLS、延遲
// - edns.ip-api.com：實際使用的 DNS 伺服器（只提供 HTTP）
// - api64.ipify.org：IPv6；ipinfo.io：IP 的業者與位置
// - captive.apple.com：Wi-Fi 登入頁檢查（必須用 HTTP）
// - speed.cloudflare.com：測速（只在手動執行時）
import type { ThemeKey } from "./dots"

declare const Storage: {
  get<T = unknown>(key: string): T | null
  set<T = unknown>(key: string, value: T): boolean
  remove(key: string): void
}
declare const Device: { networkInterfaces(): Record<string, InterfaceAddress[] | undefined> }
declare const Notification: { schedule(options: { title: string; body?: string }): Promise<unknown> }

export const TRACE_URL = "https://cloudflare.com/cdn-cgi/trace"
export const EDNS_URL = "http://edns.ip-api.com/json"
export const IPIFY_URL = "https://api64.ipify.org"
export const PORTAL_URL = "http://captive.apple.com/hotspot-detect.html"
export const IPINFO_URL = "https://ipinfo.io"
export const SPEED_URL = "https://speed.cloudflare.com/__down"

const MIN = 60_000
const HOUR = 60 * MIN

/** 小工具要求的更新間隔（實際時間由 iOS 安排） */
export const RELOAD_EVERY = 3 * MIN
export const HIGH_LATENCY = 450
export const MAX_HISTORY = 24
export const MAX_EVENTS = 20
export const ALERT_COOLDOWN = 15 * MIN
export const SPEED_BYTES = 5_000_000
/** 捷徑傳來的 Wi-Fi 名稱超過這段時間就標示為可能過期 */
export const SHORTCUT_STALE = 6 * HOUR

const KEYS = {
  state: "netdash_state_v1",
  baseline: "netdash_baseline_v1",
  shortcut: "netdash_shortcut_v1",
  speed: "netdash_speed_v1",
  events: "netdash_events_v1",
  alerts: "netdash_alerts_v1",
  settings: "netdash_settings_v1",
}

/** 出口業者名稱含有這些字時，視為 VPN 或機房 */
const VPN_WORDS = [
  "vpn", "mullvad", "proton", "surfshark", "m247", "datacamp", "cyberghost", "private internet", "windscribe",
  "ipvanish", "tunnelbear", "hide.me", "hosting", "digitalocean", "linode", "vultr", "ovh", "amazon", "choopa",
  "leaseweb", "quadranet", "hetzner", "cloudflare", "wireguard", "tailscale", "fastly",
]
// 太短的字要求前後是單字邊界，避免誤中 Olympia、Nordic 之類的名稱
const VPN_SHORT = /\b(nord|pia|warp)\b/

/** 知名的公用 DNS */
const PUBLIC_DNS = ["cloudflare", "google", "quad9", "opendns", "cisco", "adguard", "nextdns", "control d", "controld", "mullvad"]

// ── 型別 ─────────────────────────────────────────────────────

export interface InterfaceAddress {
  address: string
  netmask?: string | null
  family?: string
  isInternal?: boolean
}

export type NetType = "wifi" | "cell" | ""

export interface LocalNetwork {
  type: NetType
  lan: string
}

export interface Reading {
  ts: number
  /** 毫秒；null＝這次沒量到 */
  latency: number | null
  ip: string
  colo: string
  tls: string
  http: string
  warp: string
  v6: string
  dnsIp: string
  dnsOrg: string
  /** true＝可正常上網、false＝被導到登入頁、null＝檢查失敗 */
  portal: boolean | null
  city: string
  region: string
  country: string
  org: string
  asn: string
  /** 目前這個公網 IP 從什麼時候開始 */
  ipSince: number
  ipChanges: number
  /** 延遲記錄，0＝失敗 */
  hist: number[]
  vpnOn?: boolean
  /** 這次連不上，沿用上次的資料 */
  cached?: boolean
}

export interface Baseline {
  asn: string
  country: string
  dnsOrg: string
  ssid: string
  ts: number
}

export interface ShortcutInfo {
  ssid: string
  localIP: string
  type: NetType
  vpn: boolean
  ts: number
}

export interface SpeedResult {
  mbps: number
  ts: number
  tag: string
}

export interface NetEvent {
  ts: number
  type: string
  detail: string
}

export type CheckStatus = "ok" | "warn" | "fail"

export interface Check {
  name: string
  status: CheckStatus
  text: string
}

export interface LatencyStats {
  min: number
  avg: number
  max: number
  jitter: number
  loss: number
}

export type Level = "SAFE" | "WARN" | "RISK" | "CACHE"
export type DnsTag = "PUB" | "OWN" | "ISP" | "?"

export interface Analysis {
  vpnOn: boolean
  vpnWhy: string[]
  checks: Check[]
  /** 通過的檢查比例 */
  ratio: number
  level: Level
  dnsTag: DnsTag
  type: NetType
  ssid: string
  lan: string
  gateway: string
  stale: boolean
  stats: LatencyStats
}

export interface Snapshot {
  /** null＝離線而且沒有舊資料 */
  reading: Reading | null
  analysis: Analysis | null
  speed: SpeedResult | null
  portal: boolean | null
}

export type LayoutKey = "deck" | "count"

export interface Settings {
  theme: ThemeKey
  layout: LayoutKey
  alertVpnDrop: boolean
  alertIpChange: boolean
  alertPortal: boolean
  tapUrl: string
}

export const DEFAULT_SETTINGS: Settings = {
  theme: "vermilion",
  layout: "deck",
  alertVpnDrop: true,
  alertIpChange: true,
  alertPortal: true,
  tapUrl: "",
}

// ── 本機資料 ──────────────────────────────────────────────────

function read<T>(key: string): T | null {
  try {
    const raw = Storage.get<any>(key)
    return (typeof raw === "string" ? JSON.parse(raw) : raw) ?? null
  } catch (_) {
    return null
  }
}

function write(key: string, value: unknown): void {
  try { Storage.set(key, JSON.stringify(value)) } catch (_) {}
}

export const getState = () => read<Reading>(KEYS.state)
export const getBaseline = () => read<Baseline>(KEYS.baseline)
export const getShortcut = () => read<ShortcutInfo>(KEYS.shortcut)
export const getSpeed = () => read<SpeedResult>(KEYS.speed)
export const getEvents = () => read<NetEvent[]>(KEYS.events) ?? []

export function parseTheme(value: unknown): ThemeKey | null {
  return value === "vermilion" || value === "mono" || value === "matrix" ? value : null
}

export function parseLayout(value: unknown): LayoutKey | null {
  return value === "deck" || value === "count" ? value : null
}

export function getSettings(): Settings {
  const saved = read<Partial<Settings>>(KEYS.settings) ?? {}
  const flag = (value: unknown, fallback: boolean) => (typeof value === "boolean" ? value : fallback)
  return {
    theme: parseTheme(saved.theme) ?? DEFAULT_SETTINGS.theme,
    layout: parseLayout(saved.layout) ?? DEFAULT_SETTINGS.layout,
    alertVpnDrop: flag(saved.alertVpnDrop, true),
    alertIpChange: flag(saved.alertIpChange, true),
    alertPortal: flag(saved.alertPortal, true),
    tapUrl: typeof saved.tapUrl === "string" ? saved.tapUrl.trim() : "",
  }
}

export function saveSettings(patch: Partial<Settings>): Settings {
  const next = { ...getSettings(), ...patch }
  write(KEYS.settings, next)
  return next
}

/** 小工具參數：deck／count 指定中型版面，vermilion／mono／matrix 指定配色；沒填的部分跟隨 App 設定 */
export function withParameter(settings: Settings, parameter: unknown): Settings {
  const next = { ...settings }
  for (const word of String(parameter ?? "").toLowerCase().split(/[\s,，、]+/)) {
    next.layout = parseLayout(word) ?? next.layout
    next.theme = parseTheme(word) ?? next.theme
  }
  return next
}

/** 清除所有記錄與設定 */
export function clearAll(): void {
  for (const key of Object.values(KEYS)) {
    try { Storage.remove(key) } catch (_) {}
  }
}

export function logEvent(type: string, detail: string, now = Date.now()): void {
  write(KEYS.events, [{ ts: now, type, detail }, ...getEvents()].slice(0, MAX_EVENTS))
}

async function notifyOnce(key: string, title: string, body: string, now: number): Promise<void> {
  const alerts = read<Record<string, number>>(KEYS.alerts) ?? {}
  if (now - (alerts[key] || 0) < ALERT_COOLDOWN) return
  try {
    await Notification.schedule({ title, body })
    write(KEYS.alerts, { ...alerts, [key]: now })
  } catch (_) {}
}

// ── HTTP ─────────────────────────────────────────────────────

/** 抓文字內容；連線失敗、逾時或 HTTP 錯誤都回傳 null */
async function getText(url: string, seconds = 4): Promise<string | null> {
  let timer: any
  try {
    const request = (async () => {
      const response = await fetch(url, {
        method: "GET",
        headers: { "Cache-Control": "no-cache" },
        timeout: seconds,
        allowInsecureRequest: url.startsWith("http://"),
      } as any)
      return response.ok ? String((await response.text()) ?? "") : null
    })()
    const timeout = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), seconds * 1000 + 500) })
    return await Promise.race([request, timeout])
  } catch (_) {
    return null
  } finally {
    clearTimeout(timer)
  }
}

async function getJSON(url: string, seconds = 4): Promise<any> {
  try { return JSON.parse((await getText(url, seconds)) ?? "null") } catch (_) { return null }
}

/** 解析 Cloudflare trace 的 key=value 文字 */
export function parseTrace(text: string | null): Record<string, string> {
  const out: Record<string, string> = {}
  for (const line of String(text ?? "").split("\n")) {
    const at = line.indexOf("=")
    if (at > 0) out[line.slice(0, at).trim()] = line.slice(at + 1).trim()
  }
  return out
}

// ── 探測 ─────────────────────────────────────────────────────

interface IpInfo {
  org: string
  city: string
  region: string
  country: string
}

async function lookupIp(ip: string): Promise<IpInfo | null> {
  const info = await getJSON(`${IPINFO_URL}/${encodeURIComponent(ip)}/json`)
  if (!info || typeof info !== "object" || info.error) return null
  return { org: info.org || "", city: info.city || "", region: info.region || "", country: info.country || "" }
}

export const asnOf = (org: string): string => (org.match(/^AS\d+/) ?? [""])[0]
export const ispOf = (org: string): string => org.replace(/^AS\d+\s*/, "").trim()

/** 同時探測所有服務。IP 或 DNS 沒變時沿用上次查到的業者與位置，減少查詢次數。 */
export async function probe(prev: Reading | null, now = Date.now()): Promise<Reading> {
  const started = Date.now()
  const [traced, edns, v6Text, portalText] = await Promise.all([
    getText(TRACE_URL).then((text) => ({ text, ms: Math.max(1, Date.now() - started) })),
    getJSON(EDNS_URL),
    getText(IPIFY_URL, 3),
    getText(PORTAL_URL, 3),
  ])
  const trace = parseTrace(traced.text)
  const ip = trace.ip ?? ""
  const dnsIp: string = edns?.dns?.ip || ""
  const dnsGeo: string = edns?.dns?.geo || ""
  const knownIp = prev && prev.ip === ip && prev.org ? prev : null
  const knownDns = prev && prev.dnsIp === dnsIp ? prev.dnsOrg : ""

  const [ipInfo, dnsInfo] = await Promise.all([
    ip && !knownIp ? lookupIp(ip) : null,
    dnsIp && !knownDns ? lookupIp(dnsIp) : null,
  ])
  const place = knownIp ?? ipInfo ?? { org: "", city: "", region: "", country: "" }

  return {
    ts: now,
    latency: ip ? traced.ms : null,
    ip,
    colo: trace.colo ?? "",
    tls: trace.tls ?? "",
    http: trace.http ?? "",
    warp: trace.warp ?? "off",
    v6: v6Text && v6Text.includes(":") ? v6Text.trim() : "",
    dnsIp,
    dnsOrg: knownDns || dnsInfo?.org || dnsGeo,
    portal: portalText === null ? null : portalText.includes("Success"),
    city: place.city,
    region: place.region,
    country: place.country || trace.loc || "",
    org: place.org,
    asn: asnOf(place.org),
    ipSince: now,
    ipChanges: 0,
    hist: [],
  }
}

/** 由網路介面判斷 Wi-Fi／行動網路與區網 IP */
export function classifyInterfaces(interfaces: Record<string, InterfaceAddress[] | undefined>): LocalNetwork {
  const ipv4 = (match: (name: string) => boolean) => {
    for (const [name, list] of Object.entries(interfaces ?? {})) {
      if (!match(name)) continue
      const found = (list ?? []).find((item) => /^\d+\.\d+\.\d+\.\d+$/.test(item?.address ?? "") && !item.address.startsWith("169.254."))
      if (found) return found.address
    }
    return ""
  }
  const lan = ipv4((name) => name === "en0")
  if (lan) return { type: "wifi", lan }
  // 只有 IPv6 的行動網路也算，所以這裡看任何位址
  const cell = Object.entries(interfaces ?? {}).some(([name, list]) => name.startsWith("pdp_ip")
    && (list ?? []).some((item) => item?.address && !item.address.toLowerCase().startsWith("fe80")))
  return { type: cell ? "cell" : "", lan: "" }
}

export function localNetwork(): LocalNetwork {
  try { return classifyInterfaces(Device.networkInterfaces()) } catch (_) { return { type: "", lan: "" } }
}

// ── 捷徑輸入 ──────────────────────────────────────────────────

/**
 * 解析捷徑傳來的內容。可以直接傳 Wi-Fi 名稱，也接受原版的 JSON：
 * {"ssid":"名稱","localIP":"192.168.1.2","type":"wifi","vpn":false}
 */
export function parseShortcut(input: unknown, now = Date.now()): ShortcutInfo | null {
  let data: any = input
  if (typeof input === "string") {
    const text = input.trim()
    if (!text) return null
    if (text.startsWith("{")) {
      // iOS 鍵盤的智慧標點會把引號變成彎引號
      try { data = JSON.parse(text.replace(/[“”]/g, "\"")) } catch (_) { return null }
    } else {
      data = { ssid: text }
    }
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return null
  const word = (value: unknown) => (typeof value === "string" ? value.trim() : "")
  const cell = /^(cell|cellular)$/i.test(word(data.type))
  const info: ShortcutInfo = {
    ssid: cell ? "" : word(data.ssid),
    localIP: cell ? "" : word(data.localIP) || word(data.ip),
    type: cell ? "cell" : word(data.ssid) || /^wi-?fi$/i.test(word(data.type)) ? "wifi" : "",
    vpn: data.vpn === true || data.vpn === "true",
    ts: now,
  }
  return info.ssid || info.localIP || info.type || info.vpn ? info : null
}

export function saveShortcut(info: ShortcutInfo): void {
  const prev = getShortcut()
  write(KEYS.shortcut, info)
  if (prev?.ssid !== info.ssid || prev?.type !== info.type) {
    logEvent("網路", info.type === "cell" ? "行動網路" : info.ssid || info.localIP || "Wi-Fi", info.ts)
  }
}

// ── 分析 ─────────────────────────────────────────────────────

export function latencyStats(hist: number[]): LatencyStats {
  const ok = hist.filter((ms) => ms > 0)
  const loss = hist.length ? Math.round(((hist.length - ok.length) / hist.length) * 100) : 0
  if (!ok.length) return { min: 0, avg: 0, max: 0, jitter: 0, loss }
  let diff = 0
  for (let i = 1; i < ok.length; i++) diff += Math.abs(ok[i] - ok[i - 1])
  return {
    min: Math.min(...ok),
    avg: Math.round(ok.reduce((sum, ms) => sum + ms, 0) / ok.length),
    max: Math.max(...ok),
    jitter: ok.length > 1 ? Math.round(diff / (ok.length - 1)) : 0,
    loss,
  }
}

function judgeVpn(d: Reading, base: Baseline | null, sc: ShortcutInfo | null, type: NetType): { on: boolean; why: string[] } {
  const org = d.org.toLowerCase()
  const why: string[] = []
  let score = 0
  if (d.warp === "on" || d.warp === "plus") {
    score += 3
    why.push("Cloudflare WARP")
  }
  if (VPN_WORDS.some((word) => org.includes(word)) || VPN_SHORT.test(org)) {
    score += 2
    why.push("出口是 VPN 或機房業者")
  }
  // 行動網路的 ASN 本來就和家裡不同，改看國家
  if (type !== "cell" && base?.asn && d.asn && base.asn !== d.asn) {
    score += 2
    why.push("ASN 和家裡不同")
  }
  if (base?.country && d.country && base.country !== d.country) {
    score += type === "cell" ? 2 : 1
    why.push("國家和家裡不同")
  }
  if (sc?.vpn) {
    score += 3
    why.push("捷徑回報 VPN 開啟")
  }
  return { on: score >= 2, why }
}

export function analyze(d: Reading, base: Baseline | null, sc: ShortcutInfo | null, net: LocalNetwork, now = Date.now()): Analysis {
  const type = net.type || sc?.type || ""
  const ssid = type === "wifi" ? sc?.ssid ?? "" : ""
  const lan = net.lan || (type === "wifi" ? sc?.localIP ?? "" : "")
  const vpn = judgeVpn(d, base, sc, type)

  const org = d.org.toLowerCase()
  const dnsOrg = d.dnsOrg.toLowerCase()
  const publicDns = PUBLIC_DNS.some((name) => dnsOrg.includes(name))
  const dnsTag: DnsTag = !d.dnsIp ? "?" : publicDns ? "PUB" : dnsOrg && dnsOrg === org ? "OWN" : "ISP"
  // VPN 開著卻還在用家裡業者的 DNS。家裡本來就設公用 DNS 的話不算洩漏。
  const leak = vpn.on && !publicDns && !!d.dnsOrg && d.dnsOrg === base?.dnsOrg && d.dnsOrg !== d.org

  const checks: Check[] = [
    d.portal === null ? { name: "PRT", status: "warn", text: "ERR" }
      : d.portal ? { name: "PRT", status: "ok", text: "OK" }
        : { name: "PRT", status: "fail", text: "CAPTIVE" },
    d.latency === null ? { name: "TLS", status: "fail", text: "BLOCKED" } : { name: "TLS", status: "ok", text: d.tls || "OK" },
    leak ? { name: "DNS", status: "fail", text: "LEAK" } : { name: "DNS", status: d.dnsIp ? "ok" : "warn", text: dnsTag },
    d.v6 && vpn.on ? { name: "V6", status: "warn", text: "EXPOSED" } : { name: "V6", status: "ok", text: d.v6 ? "ON" : "OFF" },
  ]
  if (d.latency === null) checks.push({ name: "LAT", status: "fail", text: "TIMEOUT" })
  else if (d.latency > HIGH_LATENCY) checks.push({ name: "LAT", status: "warn", text: "HIGH" })
  if (!vpn.on && ssid && base?.ssid && ssid !== base.ssid) checks.push({ name: "WIF", status: "warn", text: "UNTRUSTED" })

  const has = (status: CheckStatus) => checks.some((check) => check.status === status)
  return {
    vpnOn: vpn.on,
    vpnWhy: vpn.why,
    checks,
    ratio: checks.filter((check) => check.status === "ok").length / checks.length,
    level: d.cached ? "CACHE" : has("fail") ? "RISK" : has("warn") ? "WARN" : "SAFE",
    dnsTag,
    type,
    ssid,
    lan,
    gateway: /^\d+\.\d+\.\d+\.\d+$/.test(lan) ? lan.replace(/\d+$/, "1") : "",
    stale: !!ssid && now - (sc?.ts ?? 0) > SHORTCUT_STALE,
    stats: latencyStats(d.hist),
  }
}

// ── 主流程 ────────────────────────────────────────────────────

function snapshotOf(reading: Reading | null, portal: boolean | null, now: number): Snapshot {
  return {
    reading,
    analysis: reading ? analyze(reading, getBaseline(), getShortcut(), localNetwork(), now) : null,
    speed: getSpeed(),
    portal,
  }
}

/** 不連網，直接用上次的資料（小工具逾時時的備援） */
export function cachedSnapshot(now = Date.now()): Snapshot {
  const prev = getState()
  return snapshotOf(prev ? { ...prev, latency: null, cached: true } : null, prev?.portal ?? null, now)
}

/** 探測一次：更新記錄、寫入事件、必要時發通知 */
export async function refresh(now = Date.now()): Promise<Snapshot> {
  const settings = getSettings()
  const prev = getState()
  const probed = await probe(prev, now)
  const pushHist = (ms: number) => [...(prev?.hist ?? []), ms].slice(-MAX_HISTORY)

  if (probed.portal === false && prev?.portal !== false) {
    logEvent("登入頁", "網路需要登入或攔截了連線", now)
    if (settings.alertPortal) await notifyOnce("portal", "偵測到 Wi-Fi 登入頁", "這個網路可能需要先登入，或會攔截連線。", now)
  }

  // 連不上：保留上次的資料，把這次失敗記進延遲記錄
  if (!probed.ip) {
    if (!prev) return snapshotOf(null, probed.portal, now)
    const kept: Reading = { ...prev, hist: pushHist(0), portal: probed.portal }
    write(KEYS.state, kept)
    return snapshotOf({ ...kept, latency: null, cached: true }, probed.portal, now)
  }

  const changed = !!prev?.ip && prev.ip !== probed.ip
  const reading: Reading = {
    ...probed,
    ipSince: prev && !changed ? prev.ipSince || now : now,
    ipChanges: (prev?.ipChanges ?? 0) + (changed ? 1 : 0),
    hist: pushHist(probed.latency ?? 0),
  }
  const snapshot = snapshotOf(reading, probed.portal, now)
  const vpnOn = snapshot.analysis!.vpnOn
  reading.vpnOn = vpnOn
  write(KEYS.state, reading)

  if (prev?.vpnOn && !vpnOn) {
    logEvent("VPN 中斷", reading.ip, now)
    if (settings.alertVpnDrop) {
      const isp = ispOf(reading.org)
      await notifyOnce("vpn_drop", "VPN 已中斷", `目前的公網 IP：${reading.ip}${isp ? `（${isp}）` : ""}`, now)
    }
  }
  if (changed) {
    logEvent("IP 變更", `${shortIP(prev!.ip)} → ${shortIP(reading.ip)}`, now)
    if (settings.alertIpChange && vpnOn) await notifyOnce("ip_change", "VPN 的 IP 已變更", `${prev!.ip} → ${reading.ip}`, now)
  }
  return snapshot
}

/** 把目前的網路記成家中基準 */
export function saveBaseline(reading: Reading, analysis: Analysis, now = Date.now()): Baseline {
  const base: Baseline = { asn: reading.asn, country: reading.country, dnsOrg: reading.dnsOrg, ssid: analysis.ssid, ts: now }
  write(KEYS.baseline, base)
  logEvent("基準", [base.asn, base.ssid].filter(Boolean).join(" ") || base.country, now)
  return base
}

/** 從 Cloudflare 下載約 5 MB 測速；失敗回傳 null */
export async function speedTest(): Promise<SpeedResult | null> {
  const started = Date.now()
  let timer: any
  try {
    const download = (async () => {
      const response = await fetch(`${SPEED_URL}?bytes=${SPEED_BYTES}`, { timeout: 25 } as any)
      return response.ok ? (await response.arrayBuffer()).byteLength : 0
    })()
    const timeout = new Promise<number>((resolve) => { timer = setTimeout(() => resolve(0), 26_000) })
    const bytes = await Promise.race([download, timeout])
    // 收到的不是完整檔案（例如被限流）就不採計
    if (bytes < SPEED_BYTES * 0.9) return null
    const seconds = Math.max(0.05, (Date.now() - started) / 1000)
    const net = localNetwork()
    const sc = getShortcut()
    const type = net.type || sc?.type || ""
    const tag = type === "cell" ? "行動網路" : type === "wifi" ? sc?.ssid || "Wi-Fi" : ""
    const result = { mbps: Math.round((bytes * 8) / seconds / 1e5) / 10, ts: Date.now(), tag }
    write(KEYS.speed, result)
    logEvent("測速", `${result.mbps} Mbps${tag ? `（${tag}）` : ""}`)
    return result
  } catch (_) {
    return null
  } finally {
    clearTimeout(timer)
  }
}

// ── 格式化 ────────────────────────────────────────────────────

const two = (n: number) => String(n).padStart(2, "0")

export function clock(ts: number): string {
  const d = new Date(ts)
  return `${two(d.getHours())}:${two(d.getMinutes())}`
}

export function dateClock(ts: number): string {
  const d = new Date(ts)
  return `${d.getMonth() + 1}/${d.getDate()} ${clock(ts)}`
}

/** 點陣畫面用的精簡時間長度：45S、12M、3H、5D */
export function ageShort(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 60) return `${s}S`
  const m = Math.round(s / 60)
  if (m < 60) return `${m}M`
  const h = Math.round(m / 60)
  return h < 48 ? `${h}H` : `${Math.round(h / 24)}D`
}

export function ageText(ms: number): string {
  const m = Math.floor(Math.max(0, ms) / MIN)
  if (m < 1) return "剛剛"
  if (m < 60) return `${m} 分鐘前`
  const h = Math.floor(m / 60)
  return h < 48 ? `${h} 小時前` : `${Math.floor(h / 24)} 天前`
}

/** IPv6 太長，只留開頭兩段與最後一段 */
export function shortIP(ip: string): string {
  if (!ip.includes(":")) return ip || "?"
  const parts = ip.split(":").filter(Boolean)
  return parts.length <= 3 ? ip : `${parts[0]}:${parts[1]}..${parts[parts.length - 1]}`
}

const CHECK_LABELS: Record<string, string> = {
  PRT: "Wi-Fi 登入頁", TLS: "加密連線", DNS: "DNS", V6: "IPv6", LAT: "延遲", WIF: "Wi-Fi 名稱",
}
const CHECK_TEXTS: Record<string, string> = {
  ERR: "檢查失敗", CAPTIVE: "需要登入", BLOCKED: "連不上", LEAK: "可能洩漏", EXPOSED: "VPN 外可見",
  TIMEOUT: "逾時", HIGH: "偏高", UNTRUSTED: "和家裡不同", PUB: "公用 DNS", OWN: "和網路同業者", ISP: "其他業者",
  "?": "查不到", ON: "有", OFF: "沒有", OK: "正常",
}

export const checkLabel = (check: Check): string => CHECK_LABELS[check.name] ?? check.name
export const checkText = (check: Check): string => CHECK_TEXTS[check.text] ?? check.text

export function levelText(level: Level): string {
  return { SAFE: "全部正常", WARN: "有警告", RISK: "有問題", CACHE: "連不上（顯示上次資料）" }[level]
}

export function netText(a: Analysis): string {
  if (a.type === "cell") return "行動網路"
  if (a.type === "wifi") return a.ssid ? `Wi-Fi「${a.ssid}」` : "Wi-Fi"
  return "無法判斷"
}

export function placeText(d: Reading): string {
  return [d.city, d.region !== d.city ? d.region : "", d.country].filter(Boolean).join(", ")
}

export function report(snapshot: Snapshot, now = Date.now()): string {
  const { reading: d, analysis: a, speed } = snapshot
  if (!d || !a) return `NetDash 診斷報告\n${dateClock(now)}\n離線，沒有可用的資料`
  const s = a.stats
  return [
    "NetDash 診斷報告",
    `時間：${dateClock(d.ts)}${d.cached ? "（目前連不上，以下是上次資料）" : ""}`,
    `VPN：${a.vpnOn ? "開啟" : "未偵測到"}${a.vpnWhy.length ? `（${a.vpnWhy.join("、")}）` : ""}`,
    `檢查：${levelText(a.level)}`,
    `公網 IP：${d.ip}${d.v6 && d.v6 !== d.ip ? `｜IPv6 ${d.v6}` : ""}`,
    `業者：${d.org || "?"}`,
    `位置：${placeText(d) || "?"}`,
    `節點：${d.colo || "?"}｜${d.tls || "?"}｜${d.http || "?"}`,
    `DNS：${d.dnsIp || "?"}（${d.dnsOrg || a.dnsTag}）`,
    `網路：${netText(a)}${a.lan ? `｜區網 ${a.lan}` : ""}${a.gateway ? `｜閘道（推測）${a.gateway}` : ""}`,
    `延遲：${d.latency === null ? "?" : `${d.latency} ms`}｜平均 ${s.avg}｜最低 ${s.min}｜最高 ${s.max}｜抖動 ${s.jitter}｜失敗 ${s.loss}%`,
    `測速：${speed ? `${speed.mbps} Mbps（${ageText(now - speed.ts)}）` : "沒有記錄"}`,
    ...a.checks.map((check) => `- ${checkLabel(check)}：${checkText(check)}`),
  ].join("\n")
}
