// Linkila Short 核心回歸測試（不需安裝套件）
// 執行：在 repo 根目錄 `node --test tests/*.mjs`（需 Node 22.18+，原生支援 import .ts）
// 這個資料夾不在 LinkilaShort/ 內，不會被 Scripting 遠端來源同步到 iPhone。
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
const lk = await import("../LinkilaShort/src/linkila.ts")
const cl = await import("../LinkilaShort/src/clean.ts")

// ── 模擬平台：Keychain、Storage、fetch ──

let keychain
let storage
let calls
let routes
let realFetch

const json = (status, body, headers = {}) => ({ status, headers, text: async () => JSON.stringify(body) })
const html = (status, body) => ({ status, headers: {}, text: async () => body })

beforeEach(() => {
  keychain = new Map()
  storage = new Map()
  calls = []
  routes = []
  globalThis.Keychain = {
    get: (k) => (keychain.has(k) ? keychain.get(k) : null),
    set: (k, v) => { keychain.set(k, v); return true },
    remove: (k) => keychain.delete(k),
  }
  globalThis.Storage = {
    get: (k) => (storage.has(k) ? storage.get(k) : null),
    set: (k, v) => { storage.set(k, v); return true },
    remove: (k) => { storage.delete(k) },
  }
  realFetch = globalThis.fetch
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url, method: init.method ?? "GET", headers: init.headers ?? {}, body: init.body, redirect: init.redirect })
    for (const [match, handler] of routes) {
      if (typeof match === "string" ? url.includes(match) : match.test(url)) return handler(url, init)
    }
    throw new Error(`沒有設定的網址：${url}`)
  }
})

afterEach(() => {
  globalThis.fetch = realFetch
  delete globalThis.Keychain
  delete globalThis.Storage
})

const KEY = "lk_live_abcdefghijklmnop1234"
const NOW = Date.parse("2026-12-03T12:44:00Z") // 台灣 20:44

const DOMAINS = {
  data: [
    { id: "d1", name: "302.buzz", isBuiltIn: true, verified: true },
    { id: "d2", name: "s.u8n.io", isBuiltIn: false, verified: true },
    { id: "d3", name: "short.im", isBuiltIn: true, verified: true },
  ],
  pageInfo: { hasNextPage: false, nextCursor: null },
}

function created(body, domain = "s.u8n.io") {
  const slug = body.slug || "Ab12Cd34"
  return {
    data: {
      id: "link-1",
      title: body.title ?? "",
      defaultDestinationURL: body.targetURL,
      shortUrls: [{ id: "s1", slug, url: `https://${body.domainName || domain}/${slug}`, domain: { name: body.domainName || domain } }],
    },
  }
}

function setupHappyPath({ title = "<title>測試頁 &amp; 範例</title>" } = {}) {
  keychain.set("linkila_api_key", KEY)
  routes.push(["/integrations/api/v1/domains", () => json(200, DOMAINS)])
  routes.push(["/integrations/api/v1/quickGenerate", (_, init) => json(200, created(JSON.parse(init.body)))])
  routes.push([/^https:\/\/example\.com/, () => html(200, `<html><head>${title}</head></html>`)])
}

// ── 去追蹤碼（移植自 CleanURL）──

test("去除 utm_、fbclid、si 等追蹤參數，保留其他參數的順序與編碼", () => {
  const r = cl.cleanURL("https://Example.com/a?utm_source=x&id=1&fbclid=abc&q=%E4%B8%AD&si=zz")
  assert.equal(r.url, "https://example.com/a?id=1&q=%E4%B8%AD")
  assert.equal(r.removed, 3)
})

test("全部參數都是追蹤碼時不留下問號", () => {
  assert.equal(cl.cleanURL("https://example.com/p?utm_medium=a&gclid=b").url, "https://example.com/p")
})

test("X 移除 s／t，YouTube 保留 t 時間點", () => {
  assert.equal(cl.cleanURL("https://x.com/u/status/1?s=20&t=abc").url, "https://x.com/u/status/1")
  assert.equal(cl.cleanURL("https://youtu.be/xyz?si=AAA&t=42").url, "https://youtu.be/xyz?t=42")
  assert.equal(cl.cleanURL("https://www.youtube.com/watch?v=1&t=42", { keepYouTubeTimestamp: false }).url, "https://www.youtube.com/watch?v=1")
})

test("v7 規則：新增的全站參數都會移除，名稱不分大小寫、可為編碼過的名稱", () => {
  assert.equal(cl.TRACKING_RULES.version, 7)
  const added = ["mc_cid", "_gl", "gclsrc", "yclid", "twclid", "twclkd", "ttclid", "srsltid", "wbraid", "gbraid",
    "spm", "soc_src", "soc_trk", "s_kwcid", "_hsenc", "_hsmi", "mkt_tok", "scid", "dm_i", "epik", "rdt_cid",
    "li_fat_id", "hpir", "http_ref", "g_st"]
  const query = added.map((name, i) => `${name}=${i}`).join("&")
  const r = cl.cleanURL(`https://shop.example.com/item?id=42&${query}&SRSLTID=x&__cft__%5B0%5D=AZ`)
  assert.equal(r.url, "https://shop.example.com/item?id=42")
  assert.equal(r.removed, added.length + 2)
})

test("補充清單（Trackless Links）的參數全站移除", () => {
  assert.equal(cl.EXTRA_GLOBAL_PARAMS.length, 17)
  const query = cl.EXTRA_GLOBAL_PARAMS.map((name, i) => `${name}=${i}`).join("&")
  const r = cl.cleanURL(`https://example.com/p?id=1&${query}&pk_cid=keep`)
  assert.equal(r.url, "https://example.com/p?id=1&pk_cid=keep", "只移除列出的名稱，沒有 pk_ 前綴")
  assert.equal(r.removed, 17)
})

test("v7 規則：Instagram 專屬參數只在 instagram.com 移除，其他網站保留", () => {
  const ig = "https://www.instagram.com/p/Cx1/?img_index=2&igsi=a&stkn=b&mdxt=c&rpxt=d&bqrl=e&jplx=f&evlk=g&__instagram_share_token__=h&igsh=i"
  assert.equal(cl.cleanURL(ig).url, "https://www.instagram.com/p/Cx1/")
  assert.equal(cl.cleanURL(ig).removed, 10)
  assert.equal(cl.cleanURL("https://example.com/?igsi=a&s=1&t=2").url, "https://example.com/?igsi=a&s=1&t=2")
  assert.equal(cl.cleanURL("https://mobile.twitter.com/u/status/1?s=46&t=x").url, "https://mobile.twitter.com/u/status/1")
})

test("縮短用的 tidyURL 保留 # 之後的內容", () => {
  assert.equal(
    cl.tidyURL("https://docs.google.com/spreadsheets/d/abc/edit?utm_source=x&gid=1#gid=1").url,
    "https://docs.google.com/spreadsheets/d/abc/edit?gid=1#gid=1",
  )
  assert.equal(cl.tidyURL("https://nodb.example/dashboard/#/nc/view/9a").url, "https://nodb.example/dashboard/#/nc/view/9a")
  // CleanURL 原本的行為：丟掉 #
  assert.equal(cl.cleanURL("https://example.com/a#top").url, "https://example.com/a")
})

test("拆開 l.facebook.com 外連，story.php 改成貼文網址", () => {
  const inner = encodeURIComponent("https://news.example.com/a?utm_campaign=fb&id=9")
  assert.equal(cl.tidyURL(`https://l.facebook.com/l.php?u=${inner}&h=AT0`).url, "https://news.example.com/a?id=9")
  assert.equal(
    cl.tidyURL("https://m.facebook.com/story.php?story_fbid=555&id=100&mibextid=x").url,
    "https://www.facebook.com/100/posts/555",
  )
})

// ── 連網還原分享連結（同 CleanURL）──

const redirect = (location) => ({ status: 302, headers: { Location: location }, url: "", text: async () => "" })
const landed = (url) => ({ status: 200, headers: {}, url, text: async () => "" })

test("Facebook /share/ 連結：讀 302 的 Location，不跟隨轉址，再轉成貼文網址並去追蹤碼", async () => {
  routes.push(["facebook.com/share/p/AbC", () => redirect("https://www.facebook.com/story.php?story_fbid=555&id=100&mibextid=wwXIfr")])
  const r = await cl.cleanForShortening("https://www.facebook.com/share/p/AbC/?mibextid=wwXIfr")
  assert.equal(r.url, "https://www.facebook.com/100/posts/555")
  assert.equal(r.resolved, true)
  assert.equal(calls[0].method, "HEAD")
  assert.equal(calls[0].redirect, "manual")
})

test("Threads /share/ 連結還原成貼文網址，去掉 xmt／slof", async () => {
  routes.push(["threads.com/share/", () => redirect("https://www.threads.com/@someone/post/DAbc123?xmt=AQF0&slof=1")])
  const r = await cl.cleanForShortening("https://www.threads.com/share/xYz9")
  assert.equal(r.url, "https://www.threads.com/@someone/post/DAbc123")
  assert.equal(r.removed, 2)
  assert.equal(r.resolved, true)
})

test("Threads 轉到登入頁不算還原，保留原本的分享連結", async () => {
  routes.push(["threads.com/share/", () => redirect("https://www.threads.com/login?next=%2Fshare%2FxYz9")])
  const r = await cl.cleanForShortening("https://www.threads.com/share/xYz9")
  assert.equal(r.url, "https://www.threads.com/share/xYz9")
  assert.equal(r.resolved, false)
  assert.equal(calls.length, 2, "HEAD 和 GET 都試過")
})

test("平台跟隨了轉址時改用最終網址；落到 Facebook 登入頁就從 next 取回", async () => {
  const next = encodeURIComponent("https://www.facebook.com/someone/posts/9?mibextid=z")
  routes.push(["fb.watch", () => landed(`https://m.facebook.com/login/?next=${next}`)])
  const r = await cl.cleanForShortening("https://fb.watch/abc123/")
  assert.equal(r.url, "https://www.facebook.com/someone/posts/9")
  assert.equal(r.resolved, true)
})

test("HEAD 沒有轉址時改用 GET", async () => {
  routes.push(["threads.com/share/", (_, init) =>
    init.method === "HEAD" ? landed("https://www.threads.com/share/xYz9") : redirect("/@someone/post/Q1?xmt=1")])
  const r = await cl.cleanForShortening("https://www.threads.com/share/xYz9")
  assert.equal(r.url, "https://www.threads.com/@someone/post/Q1")
})

test("連不上網時用本機清理的結果；一般網址不連網", async () => {
  routes.push(["facebook.com/share/", () => { throw new Error("offline") }])
  const r = await cl.cleanForShortening("https://www.facebook.com/share/v/Zz/?mibextid=a&utm_source=x")
  assert.equal(r.url, "https://www.facebook.com/share/v/Zz/")
  assert.equal(r.resolved, false)
  calls.length = 0
  const plain = await cl.cleanForShortening("https://example.com/a?utm_source=x#top")
  assert.equal(plain.url, "https://example.com/a#top")
  assert.equal(calls.length, 0)
  const off = await cl.cleanForShortening("https://www.threads.com/share/xYz9?xmt=1", { network: false })
  assert.equal(off.url, "https://www.threads.com/share/xYz9")
  assert.equal(calls.length, 0)
})

test("清理摘要文字", () => {
  assert.equal(lk.cleanSummary({ removed: 0, resolved: false }), "")
  assert.equal(lk.cleanSummary({ removed: 2, resolved: false }), "已去除 2 個追蹤參數")
  assert.equal(lk.cleanSummary({ removed: 0, resolved: true }), "已還原分享連結")
  assert.equal(lk.cleanSummary({ removed: 2, resolved: true }), "已還原分享連結、去除 2 個追蹤參數")
})

test("完整流程：Threads 分享連結先還原、去追蹤碼，再建立短網址", async () => {
  keychain.set("linkila_api_key", KEY)
  routes.push(["threads.com/share/", () => redirect("https://www.threads.com/@someone/post/DAbc123?xmt=AQF0&slof=1")])
  routes.push(["/quickGenerate", (_, init) => json(200, created(JSON.parse(init.body)))])
  const settings = { domains: [], clean: true, fetchTitle: false, askSlug: false }
  const r = await lk.shorten("https://www.threads.com/share/xYz9", { settings, now: NOW })
  assert.equal(r.target, "https://www.threads.com/@someone/post/DAbc123")
  assert.equal(r.resolved, true)
  assert.equal(r.removed, 2)
  assert.equal(JSON.parse(calls.at(-1).body).targetURL, "https://www.threads.com/@someone/post/DAbc123")
})

// ── 輸入與格式 ──

test("輸入來源順序：網址 → 文字 → 捷徑參數 → 剪貼簿", () => {
  assert.equal(lk.pickInputURL({ urls: ["https://a.com/1"], texts: ["看這個 https://b.com/2"] }), "https://a.com/1")
  assert.equal(lk.pickInputURL({ urls: [], texts: ["看這個 https://b.com/2 很好笑"] }), "https://b.com/2")
  assert.equal(lk.pickInputURL({ shortcut: { type: "text", value: "https://c.com/3" } }), "https://c.com/3")
  assert.equal(lk.pickInputURL({ shortcut: { type: "json", value: { link: "https://d.com/4" } } }), "https://d.com/4")
  assert.equal(lk.pickInputURL({ clipboard: "https://e.com/5" }), "https://e.com/5")
  assert.equal(lk.pickInputURL({ texts: ["沒有網址"], clipboard: "也沒有" }), null)
})

test("金鑰去掉空白與 Bearer 前綴，格式不對回傳空字串", () => {
  assert.equal(lk.normalizeKey("  Bearer lk_abcdefgh123  \n"), "lk_abcdefgh123")
  assert.equal(lk.normalizeKey("short"), "")
  assert.equal(lk.normalizeKey("has space inside"), "")
})

test("自訂短碼：留空隨機、去掉開頭斜線、不合法回傳 null", () => {
  assert.equal(lk.normalizeSlug(""), "")
  assert.equal(lk.normalizeSlug("  /powerz "), "powerz")
  assert.equal(lk.normalizeSlug("result_2026"), "result_2026")
  assert.equal(lk.normalizeSlug("有中文"), null)
  assert.equal(lk.normalizeSlug("a b"), null)
})

test("網頁標題：<title> 優先，解碼實體並壓縮空白；沒有再用 og:title", () => {
  assert.equal(lk.parseTitle("<title>\n  A &amp; B &#39;C&#x27; \n</title>"), "A & B 'C'")
  assert.equal(lk.parseTitle('<meta property="og:title" content="OG 標題">'), "OG 標題")
  assert.equal(lk.parseTitle('<meta content="反過來" property="og:title">'), "反過來")
  assert.equal(lk.parseTitle("<p>沒有標題</p>"), "")
  assert.equal(lk.parseTitle(`<title>${"長".repeat(300)}</title>`).length, 200)
})

test("時間顯示用台灣時間", () => {
  assert.equal(lk.fmtTime(NOW, NOW), "20:44")
  assert.equal(lk.fmtTime(Date.parse("2026-09-22T12:44:00Z"), NOW), "9/22 20:44")
  assert.equal(lk.fmtTime(Date.parse("2025-10-25T11:16:00Z"), NOW), "2025/10/25")
})

// ── 網域 ──

test("讀取網域：自訂網域排前面，自動模式挑已驗證的自訂網域", async () => {
  setupHappyPath()
  const domains = await lk.listDomains()
  assert.deepEqual(domains.map((d) => d.name), ["s.u8n.io", "302.buzz", "short.im"])
  assert.equal(calls[0].headers.Authorization, `Bearer ${KEY}`)
  assert.equal(lk.autoDomain(domains), "s.u8n.io")
  assert.equal(lk.autoDomain(domains.filter((d) => d.builtIn)), "")
  assert.deepEqual(lk.getCachedDomains(), domains)
})

test("網域分頁會跟著 nextCursor 往下讀", async () => {
  keychain.set("linkila_api_key", KEY)
  routes.push(["cursor=p2", () => json(200, { data: [{ name: "b.example", isBuiltIn: false, verified: true }], pageInfo: { hasNextPage: false } })])
  routes.push(["/domains", () => json(200, { data: [{ name: "a.example", isBuiltIn: true, verified: true }], pageInfo: { hasNextPage: true, nextCursor: "p2" } })])
  const domains = await lk.listDomains()
  assert.deepEqual(domains.map((d) => d.name), ["b.example", "a.example"])
  assert.equal(calls.length, 2)
})

test("可選網域：沒勾＝自動，勾的依帳號網域順序排列", () => {
  const domains = [
    { name: "s.u8n.io", builtIn: false, verified: true },
    { name: "302.buzz", builtIn: true, verified: true },
    { name: "short.im", builtIn: true, verified: true },
  ]
  const with_ = (picked) => ({ ...lk.DEFAULT_SETTINGS, domains: picked })
  assert.deepEqual(lk.domainChoices(with_([]), domains), ["s.u8n.io"])
  assert.deepEqual(lk.domainChoices(with_([]), domains.filter((d) => d.builtIn)), [], "沒有自訂網域就交給 Linkila 預設")
  assert.deepEqual(lk.domainChoices(with_(["short.im", "s.u8n.io"]), domains), ["s.u8n.io", "short.im"])
  assert.deepEqual(lk.domainChoices(with_(["old.example", "302.buzz"]), domains), ["302.buzz", "old.example"], "帳號裡找不到的排最後")
})

test("勾選／取消勾選網域", () => {
  assert.deepEqual(lk.toggleDomain([], "s.u8n.io"), ["s.u8n.io"])
  assert.deepEqual(lk.toggleDomain(["s.u8n.io", "short.im"], "s.u8n.io"), ["short.im"])
})

test("1.0.0 的單一網域設定轉成可選網域清單", () => {
  storage.set("linkila_settings_v1", JSON.stringify({ domain: "short.im", clean: false, fetchTitle: true, askSlug: false }))
  assert.deepEqual(lk.getSettings().domains, ["short.im"])
  storage.set("linkila_settings_v1", JSON.stringify({ domain: null }))
  assert.deepEqual(lk.getSettings().domains, [])
  storage.set("linkila_settings_v1", JSON.stringify({ domain: "" }))
  assert.deepEqual(lk.getSettings().domains, [])
  storage.set("linkila_settings_v1", JSON.stringify({ domains: ["a.example", "a.example", 3, ""] }))
  assert.deepEqual(lk.getSettings().domains, ["a.example"])
})

test("分享時選的網域會帶進請求，並挑回那個網域的短網址", async () => {
  setupHappyPath()
  await lk.listDomains()
  const settings = { domains: ["s.u8n.io", "short.im"], clean: true, fetchTitle: false, askSlug: false }
  const r = await lk.shorten("https://example.com/a", { domain: "short.im", settings, now: NOW })
  assert.equal(r.shortUrl, "https://short.im/Ab12Cd34")
  assert.equal(JSON.parse(calls.at(-1).body).domainName, "short.im")
  const first = await lk.shorten("https://example.com/b", { settings, now: NOW })
  assert.equal(first.shortUrl, "https://s.u8n.io/Ab12Cd34", "沒指定就用第一個可選網域")
})

// ── 建立短網址 ──

test("完整流程：去追蹤碼、抓標題、帶網域建立，結果寫入紀錄", async () => {
  setupHappyPath()
  await lk.listDomains()
  const r = await lk.shorten("https://example.com/post?id=7&utm_source=threads&fbclid=x", { now: NOW })
  assert.equal(r.shortUrl, "https://s.u8n.io/Ab12Cd34")
  assert.equal(r.target, "https://example.com/post?id=7")
  assert.equal(r.title, "測試頁 & 範例")
  assert.equal(r.removed, 2)

  const post = calls.find((c) => c.url.endsWith("/quickGenerate"))
  assert.equal(post.method, "POST")
  assert.equal(post.headers.Authorization, `Bearer ${KEY}`)
  assert.equal(post.headers["Content-Type"], "application/json")
  assert.deepEqual(JSON.parse(post.body), {
    targetURL: "https://example.com/post?id=7",
    domainName: "s.u8n.io",
    title: "測試頁 & 範例",
  })
  assert.deepEqual(lk.getHistory().map((x) => x.shortUrl), ["https://s.u8n.io/Ab12Cd34"])
})

test("關掉去追蹤碼與抓標題、沒有網域快取時交給 Linkila 預設、自訂短碼", async () => {
  setupHappyPath()
  const settings = { domains: [], clean: false, fetchTitle: false, askSlug: false }
  const r = await lk.shorten("https://example.com/?utm_source=x", { slug: "launch", settings, now: NOW })
  assert.equal(r.target, "https://example.com/?utm_source=x")
  assert.equal(r.removed, 0)
  assert.equal(calls.length, 1, "沒有抓標題")
  assert.deepEqual(JSON.parse(calls[0].body), { targetURL: "https://example.com/?utm_source=x", slug: "launch" })
})

test("標題抓不到（逾時、錯誤狀態）仍然建立短網址", async () => {
  keychain.set("linkila_api_key", KEY)
  routes.push(["/quickGenerate", (_, init) => json(200, created(JSON.parse(init.body)))])
  routes.push(["example.com", () => html(503, "<title>錯誤頁</title>")])
  const r = await lk.shorten("https://example.com/x", { settings: lk.DEFAULT_SETTINGS, now: NOW })
  assert.equal(r.title, "")
  assert.equal(JSON.parse(calls.at(-1).body).title, undefined)
})

test("回應有多個短網址時挑指定網域的那個", () => {
  const data = {
    shortUrls: [
      { url: "https://short.im/x", domain: { name: "short.im" } },
      { url: "https://s.u8n.io/y", domain: { name: "s.u8n.io" } },
    ],
  }
  assert.equal(lk.pickShortUrl(data, "s.u8n.io"), "https://s.u8n.io/y")
  assert.equal(lk.pickShortUrl(data, ""), "https://short.im/x")
  assert.equal(lk.pickShortUrl({ shortUrls: [] }, ""), "")
})

test("紀錄同一個短網址不重複，最多 30 筆", () => {
  for (let i = 0; i < 35; i++) lk.addHistory({ id: String(i), shortUrl: `https://s.u8n.io/${i}`, target: "t", title: "", createdAt: i })
  lk.addHistory({ id: "5", shortUrl: "https://s.u8n.io/5", target: "t", title: "", createdAt: 99 })
  const h = lk.getHistory()
  assert.equal(h.length, 30)
  assert.equal(h[0].shortUrl, "https://s.u8n.io/5")
  assert.equal(h.filter((x) => x.shortUrl === "https://s.u8n.io/5").length, 1)
})

// ── 錯誤 ──

test("沒有金鑰或不是網址時不發任何請求", async () => {
  await assert.rejects(lk.shorten("https://example.com"), (e) => e.code === "NO_KEY")
  keychain.set("linkila_api_key", KEY)
  await assert.rejects(lk.shorten("ftp://example.com/a"), (e) => e.code === "NO_URL")
  await assert.rejects(lk.shorten("不是網址"), (e) => e.code === "NO_URL")
  assert.equal(calls.length, 0)
})

test("API 錯誤轉成中文說明", async () => {
  keychain.set("linkila_api_key", KEY)
  const cases = [
    [401, { error: "Missing or invalid API key", code: "unauthorized" }, {}, "AUTH", /API 金鑰無效/],
    [403, { error: "An active subscription is required.", code: "forbidden" }, {}, "FORBIDDEN", /active subscription/],
    [429, { error: "Rate limit exceeded", code: "rate_limited" }, { "Retry-After": "12" }, "RATE", /12 秒後/],
    [400, { error: "Slug is already taken", code: "invalid_request" }, {}, "INVALID", /Slug is already taken/],
    [500, {}, {}, "API", /HTTP 500/],
  ]
  for (const [status, body, headers, code, pattern] of cases) {
    routes.length = 0
    routes.push(["/quickGenerate", () => json(status, body, headers)])
    await assert.rejects(
      lk.createShortLink({ target: "https://example.com" }),
      (e) => e.code === code && pattern.test(e.message),
      `HTTP ${status}`,
    )
  }
})

test("網路錯誤與回應沒有短網址", async () => {
  keychain.set("linkila_api_key", KEY)
  routes.push(["/quickGenerate", () => { throw new Error("The Internet connection appears to be offline.") }])
  await assert.rejects(lk.createShortLink({ target: "https://example.com" }), (e) => e.code === "NETWORK")
  routes.length = 0
  routes.push(["/quickGenerate", () => json(200, { data: { id: "x", shortUrls: [] } })])
  await assert.rejects(lk.createShortLink({ target: "https://example.com" }), /沒有短網址/)
})

test("換金鑰會清掉網域快取，清除全部會刪掉金鑰與紀錄", async () => {
  setupHappyPath()
  await lk.listDomains()
  lk.addHistory({ id: "1", shortUrl: "https://s.u8n.io/a", target: "t", title: "", createdAt: 1 })
  assert.equal(lk.saveKey("Bearer new_key_1234567"), true)
  assert.equal(keychain.get("linkila_api_key"), "new_key_1234567")
  assert.deepEqual(lk.getCachedDomains(), [])
  assert.equal(lk.saveKey("bad"), false)
  lk.clearAll()
  assert.equal(lk.hasKey(), false)
  assert.deepEqual(lk.getHistory(), [])
})

test("設定存取：沒存過用預設值，部分更新保留其他欄位", () => {
  assert.deepEqual(lk.getSettings(), lk.DEFAULT_SETTINGS)
  lk.saveSettings({ askSlug: true })
  lk.saveSettings({ domains: ["s.u8n.io"] })
  assert.deepEqual(lk.getSettings(), { domains: ["s.u8n.io"], clean: true, fetchTitle: true, askSlug: true })
})
