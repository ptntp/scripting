// NetDash 核心回歸測試（不需安裝套件）
// 執行：在 repo 根目錄 `node --test tests/*.mjs`（需 Node 22.18+，原生支援 import .ts）
// 這個資料夾不在 NetDash/ 內，不會被 Scripting 遠端來源同步到 iPhone。
import { test, beforeEach, afterEach } from "node:test"
import assert from "node:assert/strict"
import { registerHooks } from "node:module"

registerHooks({
  resolve(specifier, context, next) {
    try {
      return next(specifier, context)
    } catch (error) {
      if (specifier.startsWith(".") && !/\.[cm]?[jt]sx?$/.test(specifier)) return next(`${specifier}.ts`, context)
      throw error
    }
  },
})
const nd = await import("../NetDash/src/netdash.ts")
const dots = await import("../NetDash/src/dots.ts")
const scenes = await import("../NetDash/src/scenes.ts")

const NOW = Date.parse("2026-12-28T04:00:00Z")
const HOME = "AS3462 Data Communication Business Group"
const VPN = "AS9009 M247 Europe SRL"
const WIFI = { en0: [{ address: "fe80::1" }, { address: "192.168.1.23" }], pdp_ip0: [{ address: "10.1.2.3" }] }
const CELL = { en0: [{ address: "fe80::1" }], pdp_ip0: [{ address: "10.1.2.3" }] }

let storage
let calls
let notes
let net // 每個測試可以改的網路狀態
let realFetch

const res = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
  arrayBuffer: async () => new ArrayBuffer(typeof body === "number" ? body : 0),
})

beforeEach(() => {
  storage = new Map()
  calls = []
  notes = []
  net = {
    down: false, ip: "203.0.113.45", warp: "off", dns: "198.51.100.53", v6: "", portal: "<HTML>Success</HTML>",
    org: { "203.0.113.45": HOME, "198.51.100.53": HOME, "198.51.100.201": VPN, "192.0.2.8": "AS13335 Cloudflare, Inc." },
    country: { "198.51.100.201": "JP" }, interfaces: WIFI, speedBytes: nd.SPEED_BYTES, speedStatus: 200,
  }
  globalThis.Storage = {
    get: (k) => storage.get(k) ?? null,
    set: (k, v) => { storage.set(k, v); return true },
    remove: (k) => { storage.delete(k) },
  }
  globalThis.Device = { networkInterfaces: () => net.interfaces }
  globalThis.Notification = { schedule: async (n) => { notes.push(n.title) } }
  realFetch = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init })
    if (url === nd.PORTAL_URL && net.portal !== null) return res(net.portal)
    if (net.down) throw new Error("The Internet connection appears to be offline.")
    if (url === nd.TRACE_URL) return res(`ip=${net.ip}\ncolo=TPE\ntls=TLSv1.3\nhttp=http/3\nwarp=${net.warp}\nloc=TW\n`)
    if (url === nd.EDNS_URL) return res({ dns: { ip: net.dns, geo: "Taiwan - ISP" } })
    if (url === nd.IPIFY_URL) return res(net.v6 || net.ip)
    if (url.startsWith(nd.SPEED_URL)) return res(net.speedBytes, net.speedStatus)
    const ip = decodeURIComponent(url.match(/ipinfo\.io\/([^/]+)\/json/)?.[1] ?? "")
    if (ip) return res({ org: net.org[ip], city: "Taipei", region: "Taiwan", country: net.country[ip] ?? "TW" })
    throw new Error(`沒有設定的網址：${url}`)
  }
})

afterEach(() => {
  globalThis.fetch = realFetch
  delete globalThis.Storage
  delete globalThis.Device
  delete globalThis.Notification
})

const names = (analysis) => Object.fromEntries(analysis.checks.map((c) => [c.name, `${c.status}:${c.text}`]))
const lookups = () => calls.filter((c) => c.url.startsWith(nd.IPINFO_URL)).length

// ── 探測與記錄 ──

test("一般網路：讀到 IP、業者、DNS，檢查全部通過", async () => {
  const { reading, analysis } = await nd.refresh(NOW)
  assert.equal(reading.ip, "203.0.113.45")
  assert.equal(reading.asn, "AS3462")
  assert.equal(reading.colo, "TPE")
  assert.equal(reading.hist.length, 1)
  assert.equal(analysis.level, "SAFE")
  assert.equal(analysis.vpnOn, false)
  assert.equal(analysis.dnsTag, "OWN")
  assert.equal(analysis.lan, "192.168.1.23")
  assert.equal(analysis.gateway, "192.168.1.1")
  assert.deepEqual(notes, [])
})

test("只有 HTTP 的端點才允許不安全連線", async () => {
  await nd.refresh(NOW)
  for (const { url, init } of calls) assert.equal(init.allowInsecureRequest, url.startsWith("http://"), url)
})

test("IP 與 DNS 沒變時不重查業者；變了才查", async () => {
  await nd.refresh(NOW)
  assert.equal(lookups(), 2)
  await nd.refresh(NOW + 1000)
  assert.equal(lookups(), 2)
  net.ip = "198.51.100.201"
  const { reading } = await nd.refresh(NOW + 2000)
  assert.equal(lookups(), 3)
  assert.equal(reading.org, VPN)
  assert.equal(reading.ipChanges, 1)
  assert.equal(reading.ipSince, NOW + 2000)
})

test("連不上：沿用上次資料並標示 CACHE，失敗記進延遲記錄，恢復後照常", async () => {
  await nd.refresh(NOW)
  net.down = true
  const { reading, analysis } = await nd.refresh(NOW + 1000)
  assert.equal(reading.ip, "203.0.113.45")
  assert.equal(reading.latency, null)
  assert.equal(reading.ts, NOW, "資料時間要是上次成功的時間")
  assert.equal(analysis.level, "CACHE")
  assert.equal(analysis.stats.loss, 50)
  net.down = false
  const back = await nd.refresh(NOW + 2000)
  assert.equal(back.analysis.level, "SAFE")
  assert.equal(back.reading.cached, undefined)
  assert.equal(back.reading.hist.length, 3)
})

test("離線而且沒有舊資料：回傳空結果，每種版面都畫得出來", async () => {
  net.down = true
  const snapshot = await nd.refresh(NOW)
  assert.equal(snapshot.reading, null)
  assert.match(nd.report(snapshot, NOW), /離線/)
  for (const kind of Object.keys(scenes.DESIGN_SIZE)) scenes.buildScene(kind, snapshot, nd.DEFAULT_SETTINGS, NOW)
})

test("延遲記錄與事件都有上限", async () => {
  for (let i = 0; i < 30; i++) {
    net.ip = i % 2 ? "203.0.113.45" : "192.0.2.8"
    await nd.refresh(NOW + i * 1000)
  }
  assert.equal(nd.getState().hist.length, nd.MAX_HISTORY)
  assert.equal(nd.getEvents().length, nd.MAX_EVENTS)
})

// ── VPN 判斷 ──

async function atHome() {
  const { reading, analysis } = await nd.refresh(NOW)
  nd.saveBaseline(reading, analysis, NOW)
}

test("出口是機房業者時判斷為 VPN；業者名稱剛好含 pia、nord 的不算", async () => {
  net.ip = "198.51.100.201"
  assert.equal((await nd.refresh(NOW)).analysis.vpnOn, true)
  for (const [org, expected] of [["AS1 Olympia Telecom", false], ["AS2 Nordic Fiber", false], ["AS3 PIA Networks", true], ["AS4 NordVPN", true]]) {
    storage.clear()
    net.org["198.51.100.201"] = org
    assert.equal((await nd.refresh(NOW)).analysis.vpnOn, expected, org)
  }
})

test("Wi-Fi 上 ASN 和家裡不同視為 VPN；行動網路不看 ASN、只看國家", async () => {
  await atHome()
  net.ip = "192.0.2.8"
  net.org["192.0.2.8"] = "AS9674 Far EasTone"
  assert.equal((await nd.refresh(NOW + 1)).analysis.vpnOn, true)
  net.interfaces = CELL
  assert.equal((await nd.refresh(NOW + 2)).analysis.vpnOn, false)
  net.ip = "198.51.100.201"
  net.org["198.51.100.201"] = "AS2516 KDDI"
  assert.equal((await nd.refresh(NOW + 3)).analysis.vpnOn, true)
})

test("DNS 洩漏：VPN 開著還在用家裡業者的 DNS 才算；家裡本來就用公用 DNS 不算", async () => {
  await atHome()
  net.ip = "198.51.100.201"
  assert.equal(names((await nd.refresh(NOW + 1)).analysis).DNS, "fail:LEAK")

  storage.clear()
  net.ip = "203.0.113.45"
  net.dns = "192.0.2.8"
  await atHome()
  net.ip = "198.51.100.201"
  assert.equal(names((await nd.refresh(NOW + 1)).analysis).DNS, "ok:PUB")
})

test("VPN 開著時看得到 IPv6 會警告", async () => {
  net.v6 = "2001:db8::1"
  assert.equal(names((await nd.refresh(NOW)).analysis).V6, "ok:ON")
  net.warp = "on"
  const { analysis } = await nd.refresh(NOW + 1)
  assert.equal(names(analysis).V6, "warn:EXPOSED")
  assert.equal(analysis.level, "WARN")
})

test("延遲超過 450 ms 警告、量不到算失敗", () => {
  const reading = { ...baseReading(), latency: 451 }
  const check = (latency) => names(nd.analyze({ ...reading, latency }, null, null, { type: "", lan: "" }, NOW)).LAT
  assert.equal(check(450), undefined)
  assert.equal(check(451), "warn:HIGH")
  assert.equal(check(null), "fail:TIMEOUT")
})

// ── 通知 ──

test("VPN 中斷與 VPN 換 IP 會通知，15 分鐘內不重複", async () => {
  net.ip = "198.51.100.201"
  await nd.refresh(NOW)
  net.ip = "203.0.113.45"
  await nd.refresh(NOW + 1000)
  assert.deepEqual(notes, ["VPN 已中斷"])
  net.ip = "198.51.100.201"
  await nd.refresh(NOW + 2000)
  assert.deepEqual(notes, ["VPN 已中斷", "VPN 的 IP 已變更"])
  net.ip = "203.0.113.45"
  await nd.refresh(NOW + 3000)
  assert.equal(notes.length, 2)
  net.ip = "198.51.100.201"
  await nd.refresh(NOW + nd.ALERT_COOLDOWN + 4000)
  assert.equal(notes.length, 3)
})

test("Wi-Fi 登入頁：HTTPS 被擋、拿不到 IP 時也會通知，而且只通知一次", async () => {
  await nd.refresh(NOW)
  net.down = true
  net.portal = "<html>Please sign in</html>"
  const { analysis, portal } = await nd.refresh(NOW + 1000)
  assert.equal(portal, false)
  assert.equal(names(analysis).PRT, "fail:CAPTIVE")
  await nd.refresh(NOW + 2000)
  assert.deepEqual(notes, ["偵測到 Wi-Fi 登入頁"])
})

test("關掉通知後只記事件", async () => {
  nd.saveSettings({ alertVpnDrop: false })
  net.ip = "198.51.100.201"
  await nd.refresh(NOW)
  net.ip = "203.0.113.45"
  await nd.refresh(NOW + 1000)
  assert.deepEqual(notes, [])
  assert.ok(nd.getEvents().some((e) => e.type === "VPN 中斷"))
})

// ── 捷徑、測速、設定 ──

test("捷徑可傳 Wi-Fi 名稱、JSON（含彎引號）或字典", () => {
  assert.equal(nd.parseShortcut(" 我家 Wi-Fi ").ssid, "我家 Wi-Fi")
  const json = nd.parseShortcut('{“ssid”:“Home”,“localIP”:“192.168.1.2”,“type”:“wifi”}')
  assert.deepEqual([json.ssid, json.localIP, json.type], ["Home", "192.168.1.2", "wifi"])
  assert.equal(nd.parseShortcut({ type: "cell", ssid: "舊的" }).ssid, "")
  assert.equal(nd.parseShortcut({ vpn: true }).vpn, true)
  for (const bad of ["", "  ", "{壞掉", "{}", null, 3, []]) assert.equal(nd.parseShortcut(bad), null)
})

test("Wi-Fi 名稱：和家裡不同會警告、切到行動網路就不顯示、超過 6 小時標示過期", async () => {
  nd.saveShortcut(nd.parseShortcut("Home", NOW))
  await atHome()
  assert.equal(nd.getBaseline().ssid, "Home")
  nd.saveShortcut(nd.parseShortcut("Cafe", NOW))
  const cafe = (await nd.refresh(NOW + 1)).analysis
  assert.equal(names(cafe).WIF, "warn:UNTRUSTED")
  assert.equal(cafe.stale, false)
  assert.equal((await nd.refresh(NOW + nd.SHORTCUT_STALE + 1)).analysis.stale, true)
  net.interfaces = CELL
  const cell = (await nd.refresh(NOW + 2)).analysis
  assert.deepEqual([cell.type, cell.ssid, cell.lan], ["cell", "", ""])
  assert.equal(names(cell).WIF, undefined)
})

test("測速：成功會儲存；被限流或檔案不完整不採計", async () => {
  const result = await nd.speedTest()
  assert.ok(result.mbps > 0)
  assert.equal(nd.getSpeed().mbps, result.mbps)
  net.speedStatus = 429
  assert.equal(await nd.speedTest(), null)
  net.speedStatus = 200
  net.speedBytes = 1000
  assert.equal(await nd.speedTest(), null)
  assert.equal(nd.getSpeed().mbps, result.mbps)
})

test("設定：壞值用預設；小工具參數可個別指定版面與配色", () => {
  storage.set("netdash_settings_v1", JSON.stringify({ theme: "pink", layout: 3, alertPortal: "no" }))
  assert.deepEqual(nd.getSettings(), nd.DEFAULT_SETTINGS)
  const s = nd.withParameter(nd.DEFAULT_SETTINGS, "Count, MONO")
  assert.deepEqual([s.layout, s.theme], ["count", "mono"])
  assert.deepEqual(nd.withParameter(nd.DEFAULT_SETTINGS, ""), nd.DEFAULT_SETTINGS)
})

test("清除資料會刪掉所有 NetDash 的記錄", async () => {
  await atHome()
  nd.saveSettings({ theme: "mono" })
  nd.saveShortcut(nd.parseShortcut("Home"))
  await nd.speedTest()
  nd.clearAll()
  assert.equal(storage.size, 0)
})

// ── 點陣畫面 ──

test("點陣文字：去重音、略過畫不出來的字，全是中文時用替代文字", () => {
  assert.equal(dots.toDotText("São Paulo"), "SAO PAULO")
  assert.equal(dots.toDotText("我家 5G"), "5G")
  assert.equal(dots.toDotText("我家", "WIFI"), "WIFI")
  assert.equal(dots.textCols("I."), 3 + 1 + 2)
  const cut = dots.truncate("DATA COMMUNICATION BUSINESS GROUP", 60)
  assert.ok(cut.endsWith("..") && dots.textCols(cut) <= 60, cut)
})

function baseReading() {
  return {
    ts: NOW, latency: 1234, ip: "2001:db8:1234:5678:9abc:def0:1111:2222", colo: "TPE", tls: "TLSv1.3", http: "http/3", warp: "off",
    v6: "2001:db8:1234:5678:9abc:def0:1111:2222", dnsIp: "2001:db8:ffff:ffff::5353", dnsOrg: "AS64500 Some Very Long Resolver Name",
    portal: null, city: "Llanfairpwllgwyngyllgogerychwyrndrobwllllantysiliogogogoch", region: "Wales", country: "GB",
    org: "AS4200000000 Extremely Long Internet Service Provider Company", asn: "AS4200000000", ipSince: NOW - 9e8, ipChanges: 128,
    hist: Array.from({ length: 24 }, (_, i) => (i % 5 ? 1000 + i : 0)),
  }
}

test("資料再長也不會畫出畫面外", () => {
  const reading = baseReading()
  const sc = { ssid: "A Very Long Wi-Fi Network Name 5GHz", localIP: "", type: "wifi", vpn: false, ts: NOW }
  const analysis = nd.analyze(reading, { asn: "AS4200000000", country: "GB", dnsOrg: "", ssid: "Home", ts: 0 }, sc,
    { type: "wifi", lan: "192.168.100.200" }, NOW)
  assert.equal(analysis.checks.length, 6)
  const snapshot = { reading, analysis, speed: { mbps: 1234.5, ts: NOW - 1e9, tag: "" }, portal: null }
  for (const [kind, size] of Object.entries(scenes.DESIGN_SIZE)) {
    const scene = scenes.buildScene(kind, snapshot, nd.DEFAULT_SETTINGS, NOW)
    const margin = 20
    for (const { step, size: dot, runs } of scene.groups) {
      for (const run of runs) {
        const end = (run.n - 1) * step + dot / 2
        const right = run.x + (run.down ? dot / 2 : end)
        const bottom = run.y + (run.down ? end : dot / 2)
        assert.ok(run.x - dot / 2 >= margin && right <= size.width - margin, `${kind} 橫向超出：${run.x} → ${right}`)
        assert.ok(run.y - dot / 2 >= 16 && bottom <= size.height - 14, `${kind} 直向超出：${run.y} → ${bottom}`)
      }
    }
  }
})
