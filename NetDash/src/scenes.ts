// 各尺寸的點陣版面：把一次探測的結果排成場景（只有座標與顏色）。
// 座標沿用原版的設計稿尺寸，實際大小由 view.tsx 依小工具尺寸縮放。
import type { Theme } from "./dots"
import { Scene, THEMES, inkOn, toDotText } from "./dots"
import type { Check, Reading, Settings, Snapshot } from "./netdash"
import { HIGH_LATENCY, ageShort, clock, ispOf, shortIP } from "./netdash"

export type SceneKind = "small" | "deck" | "count" | "large"

export const DESIGN_SIZE: Record<SceneKind, { width: number; height: number }> = {
  small: { width: 320, height: 320 },
  deck: { width: 680, height: 320 },
  count: { width: 680, height: 320 },
  large: { width: 680, height: 700 },
}

/** 畫面要用的文字與顏色，四種版面共用 */
interface Model {
  t: Theme
  live: string
  offline: boolean
  vpnOn: boolean
  level: string
  latency: string
  latencyBad: boolean
  ip: string
  isp: string
  colo: string
  tls: string
  asn: string
  place: string
  dns: string
  dnsLeak: boolean
  lan: string
  net: string
  netTag: string
  cell: boolean
  hasNet: boolean
  stale: boolean
  v6: string
  v6Warn: boolean
  changes: string
  ipAge: string
  time: string
  stats: string
  speed: string
  speedAge: string
  hist: number[]
  ratio: number
  checks: Check[]
}

const isp = (d: Reading | null) => toDotText(ispOf(d?.org ?? ""), "UNKNOWN")

function modelOf(snapshot: Snapshot, theme: Theme, now: number): Model {
  const { reading: d, analysis: a, speed } = snapshot
  const level = a?.level ?? "ERR"
  const s = a?.stats
  const cell = a?.type === "cell"
  const wifiName = a?.ssid ? toDotText(a.ssid, "WIFI") : "WIFI"
  return {
    t: theme,
    live: level === "SAFE" ? theme.accent : level === "WARN" || level === "CACHE" ? theme.warn : theme.bad,
    offline: !d,
    vpnOn: a?.vpnOn ?? false,
    level,
    latency: d ? (d.latency === null ? "--" : String(d.latency)) : "ERR",
    latencyBad: d?.latency == null || d.latency > HIGH_LATENCY,
    ip: shortIP(d?.ip ?? ""),
    isp: isp(d),
    colo: toDotText(d?.colo ?? "", ""),
    tls: toDotText((d?.tls ?? "").replace("TLSv", "T"), ""),
    asn: d?.asn ?? "",
    place: toDotText([d?.city, d?.country].filter(Boolean).join(", "), "?"),
    dns: `DNS ${shortIP(d?.dnsIp ?? "")} ${a && a.dnsTag !== "?" ? a.dnsTag : ""}`.trim(),
    dnsLeak: a?.checks.some((c) => c.name === "DNS" && c.status === "fail") ?? false,
    lan: a?.lan ?? "",
    net: cell ? "CELLULAR" : a?.type === "wifi" ? wifiName : "NET ?",
    netTag: cell ? "CELL" : a?.type === "wifi" ? wifiName.slice(0, 8).trim() : "",
    cell,
    hasNet: !!a?.type,
    stale: a?.stale ?? false,
    v6: d?.v6 ? (d.v6 === d.ip ? "V6=PUB" : "V6 ON") : "V6 OFF",
    v6Warn: !!d?.v6 && !!a?.vpnOn,
    changes: `${d?.ipChanges ?? 0}CHG`,
    ipAge: d ? ageShort(now - d.ipSince) : "",
    time: d ? clock(d.ts) : "",
    stats: s?.avg ? `AVG ${s.avg} J${s.jitter} L${s.loss}%` : "NO SAMPLES",
    speed: speed ? `${speed.mbps >= 10 ? Math.round(speed.mbps) : speed.mbps}M` : "",
    speedAge: speed ? ageShort(now - speed.ts) : "",
    hist: d?.hist ?? [],
    ratio: a?.ratio ?? 0,
    checks: a?.checks ?? [],
  }
}

const join = (...parts: string[]) => parts.filter(Boolean).join(" ")
const statusColor = (t: Theme, check: Check) => (check.status === "ok" ? t.accent : check.status === "warn" ? t.warn : t.bad)

function screen(s: Scene, t: Theme, x: number, y: number, w: number, h: number, r = 22): void {
  s.panel({ x, y, w, h, r, fill: t.screen, edge: t.edge, edgeWidth: 1.5 })
}

/** 一排「圓點＋代號」；放不下的項目略過 */
function checkRow(s: Scene, m: Model, x: number, y: number, width: number): void {
  let left = x
  for (const check of m.checks) {
    if (left > x + width - 48) break
    const color = statusColor(m.t, check)
    s.dot(color, left + 3.5, y + 7.5, 7)
    left += 12 + s.text(check.name, left + 12, y, 2.15, check.status === "ok" ? m.t.dim : color) + 14
  }
}

function shieldButton(s: Scene, m: Model, cx: number, cy: number, r: number): void {
  s.circle(cx, cy, r, m.t.button, m.vpnOn ? m.t.accent : m.t.edge, m.vpnOn ? 2.6 : 1.8)
  s.shield(cx, cy, r * 0.9, m.vpnOn ? m.t.accent : m.t.fg, m.vpnOn)
}

function networkButton(s: Scene, m: Model, cx: number, cy: number, r: number): void {
  s.circle(cx, cy, r, m.t.button, m.stale ? m.t.warn : m.t.edge)
  const color = m.hasNet ? m.t.fg : m.t.dim
  if (m.cell) s.cellular(cx, cy, r * 0.9, color)
  else s.wifi(cx, cy, r * 0.9, color)
}

/** 底部：盾牌（VPN）、狀態膠囊、網路 */
function footer(s: Scene, m: Model, x: number, y: number, w: number, h: number, gap: number, text: string, step: number): void {
  const r = h / 2
  shieldButton(s, m, x + r, y + r, r)
  networkButton(s, m, x + w - r, y + r, r)
  const left = x + h + gap
  const width = w - (h + gap) * 2
  s.panel({ x: left, y, w: width, h, r, fill: m.live })
  s.text(text, left + width / 2, y + r - 3.5 * step, step, inkOn(m.live), { align: "center", maxWidth: width - 28 })
}

const vpnLabel = (m: Model) => (m.vpnOn ? "VPN ON" : "DIRECT")

// ── 小型 ─────────────────────────────────────────────────────

function small(s: Scene, m: Model): void {
  const { t } = m
  screen(s, t, 20, 20, 280, 280)
  s.dot(m.live, 48, 48, 12)
  s.text(m.offline ? "OFF" : m.vpnOn ? "VPN" : "NET", 62, 38, 3, t.dim)
  s.text(m.level, 278, 38, 3, m.live, { align: "right" })
  s.text(m.latency, 160, 88, m.latency.length > 3 ? 9.6 : 12, t.fg, { align: "center" })
  s.text(m.offline ? "NO ROUTE" : "MS PING", 160, 186, 2.6, t.dim, { align: "center" })
  s.wave(t, m.live, m.hist, { x: 42, y: 218, w: 236, h: 36 }, 12, 4, m.ratio)
  s.bar(t, m.live, 43, 274, 236, m.ratio)
}

// ── 中型：Dot Deck（詳細資訊） ─────────────────────────────────

function deck(s: Scene, m: Model): void {
  const { t } = m
  screen(s, t, 20, 16, 640, 224, 18)
  if (m.offline) {
    s.text("OFFLINE", 46, 68, 6.2, t.bad)
    s.text("NO ROUTE TO HOST", 46, 140, 3.2, t.dim)
    footer(s, m, 20, 250, 640, 56, 14, "OFFLINE", 2.85)
    return
  }
  const x = 38
  const right = 642
  s.dot(m.live, 42, 40, 9)
  s.text(join(m.isp.slice(0, 18).trim(), m.colo, m.tls), 53, 31, 2.4, t.dim, { maxWidth: 376 })
  const used = s.text(m.latency === "--" ? "ERR" : `${m.latency}MS`, right, 30, 2.7, m.latencyBad ? t.bad : m.live, { align: "right" })
  s.text(join(m.time, m.level === "CACHE" ? "CACHE" : ""), right - used - 13, 31, 2.4, t.dim, { align: "right" })
  s.rule(t.unlit, x, 55, right - x)

  const mid = 376
  s.column(t.unlit, mid, 64, 118)
  const leftWidth = mid - x - 13
  s.text(m.ip, x, 65, 3.8, t.fg, { maxWidth: leftWidth })
  s.text(`${m.ipAge} ${m.changes}`, x, 98, 2.3, t.dim, { maxWidth: leftWidth })
  s.text(`LOC ${m.place}`, x, 121, 2.35, t.fg, { maxWidth: leftWidth })
  s.text(m.dns, x, 143, 2.35, m.dnsLeak ? t.bad : t.dim, { maxWidth: leftWidth })
  s.text(m.lan ? `LAN ${m.lan}>1` : m.net, x, 165, 2.35, m.stale ? t.warn : t.dim, { maxWidth: leftWidth })

  const rx = mid + 16
  const rw = right - rx
  s.wave(t, m.live, m.hist, { x: rx, y: 64, w: rw, h: 46 }, 16, 5, m.ratio)
  s.text(m.stats, rx, 121, 2.3, t.fg, { maxWidth: rw })
  s.text(m.v6, rx, 143, 2.3, m.v6Warn ? t.warn : t.dim)
  s.text(m.asn, right, 143, 2.3, t.dim, { align: "right" })
  s.text(m.speed ? `SPD ${m.speed} ${m.speedAge}` : "SPD --", rx, 165, 2.3, m.speed ? t.accent : t.dim, { maxWidth: rw })

  s.bar(t, m.live, x + 1, 196, right - x, m.ratio)
  checkRow(s, m, x, 212, right - x)
  footer(s, m, 20, 250, 640, 56, 14, [vpnLabel(m), m.level, m.netTag].filter(Boolean).join("  "), 2.85)
}

// ── 中型：Dot Count（大字延遲） ────────────────────────────────

function count(s: Scene, m: Model): void {
  const { t } = m
  screen(s, t, 20, 16, 640, 288)
  s.dot(m.live, 46, 43, 12)
  s.text(m.offline ? "OFFLINE" : join("PING MS", m.colo, m.tls), 60, 34, 2.6, t.dim, { maxWidth: 290 })
  s.text(m.latency, 40, 68, m.latency.length > 4 ? 10 : 12.2, t.fg, { maxWidth: 312 })
  s.wave(t, m.live, m.hist, { x: 40, y: 176, w: 304, h: 40 }, 16, 5, m.ratio)
  s.text(join(m.stats, m.speed), 40, 230, 2.3, t.dim, { maxWidth: 308 })
  checkRow(s, m, 40, 262, 312)
  s.column(t.unlit, 364, 36, 248)

  const x = 382
  const w = 258
  if (!m.offline) {
    s.text(join(vpnLabel(m), m.level), x, 34, 2.75, m.live, { maxWidth: w })
    s.text(m.ip, x, 64, 2.9, t.fg, { maxWidth: w })
    s.text(m.isp, x, 93, 2.3, t.dim, { maxWidth: w })
    s.text(`LOC ${m.place}`, x, 116, 2.3, t.dim, { maxWidth: w })
    s.text(m.dns, x, 139, 2.3, m.dnsLeak ? t.bad : t.dim, { maxWidth: w })
    s.text(m.lan ? `LAN ${m.lan}` : m.net, x, 162, 2.3, m.stale ? t.warn : t.dim, { maxWidth: w })
    s.text(`${m.time} ${m.v6} ${m.changes}`, x, 185, 2.3, m.v6Warn ? t.warn : t.dim, { maxWidth: w })
  }
  shieldButton(s, m, x + 28, 254, 27)
  s.circle(x + 129, 254, 27, m.live)
  s.pause(x + 129, 254, 20, inkOn(m.live))
  networkButton(s, m, x + 230, 254, 27)
}

// ── 大型 ─────────────────────────────────────────────────────

function large(s: Scene, m: Model): void {
  const { t } = m
  const x = 48
  const w = 584
  screen(s, t, 24, 24, 632, 220)
  if (m.offline) {
    s.text("OFFLINE", x, 66, 7.5, t.bad)
    s.text("NO ROUTE TO HOST", x, 146, 3.4, t.dim)
  } else {
    s.text(join(m.isp.slice(0, 18).trim(), m.colo), x, 46, 3.1, t.dim, { maxWidth: 420 })
    s.text(m.latency === "--" ? "ERR" : `${m.latency}MS`, x + w, 46, 3.1, m.live, { align: "right" })
    s.text(m.ip, x, 82, 5.4, t.fg, { maxWidth: w })
    s.wave(t, m.live, m.hist, { x, y: 140, w, h: 58 }, 24, 6, m.ratio)
    s.bar(t, m.live, x + 1, 220, w, m.ratio)
  }

  screen(s, t, 24, 264, 632, 170)
  s.text(m.dns, x, 288, 3, m.dnsLeak ? t.bad : t.fg, { maxWidth: w })
  s.text(`LOC ${m.place}`, x, 324, 3, t.dim, { maxWidth: w })
  s.text(join(m.net === "NET ?" ? m.net : `NET ${m.net}`, m.lan), x, 360, 3, m.stale ? t.warn : t.dim, { maxWidth: w })
  s.text(join(m.stats, m.speed), x, 396, 3, m.live, { maxWidth: w })

  screen(s, t, 24, 454, 632, 134)
  s.text("CHECKS", x, 474, 2.6, t.dim)
  s.text(m.time, x + w, 474, 2.6, t.dim, { align: "right" })
  m.checks.slice(0, 4).forEach((check, i) => {
    const color = check.status === "ok" ? t.fg : statusColor(t, check)
    s.text(`${check.name}:${check.status === "ok" ? "OK" : check.text}`, i % 2 ? 356 : x, 508 + Math.floor(i / 2) * 34, 2.9, color, { maxWidth: 276 })
  })
  footer(s, m, 24, 608, 632, 70, 18, m.offline ? "OFFLINE" : `${vpnLabel(m)}  ${m.level}`, 3.4)
}

const LAYOUTS = { small, deck, count, large }

export function kindOf(family: string, settings: Settings): SceneKind {
  if (family === "systemSmall") return "small"
  if (family === "systemLarge") return "large"
  return settings.layout
}

export function buildScene(kind: SceneKind, snapshot: Snapshot, settings: Settings, now = Date.now()): Scene {
  const { width, height } = DESIGN_SIZE[kind]
  const scene = new Scene(width, height)
  LAYOUTS[kind](scene, modelOf(snapshot, THEMES[settings.theme], now))
  return scene
}
