// 縮短前先去除追蹤碼：移植自 Scriptable 的 CleanURL（TrackingParamRules／URLNormalizer.clean／resolveLocally）。
// Facebook 的 /share/、fb.watch 與 Threads 的 /share/ 分享連結，會像 CleanURL 一樣連網讀轉址還原成原始網址；
// 和 CleanURL 不同的是 # 之後的內容會保留（縮短網址需要）。
// 這個檔案不 import "scripting"，方便在 Node 直接測試。

// ── 追蹤參數規則（同 CleanURL TrackingParamRules v7，2026-11-20）──────────

export const TRACKING_RULES = {
  version: 7,
  updatedAt: "2026-11-20",
  globalPrefixes: ["utm_"],
  globalParams: [
    "fbclid", "gclid", "dclid", "msclkid", "mc_eid", "mc_cid", "ref", "ref_src", "ref_url", "_ga", "_gl",
    "gclsrc", "yclid", "twclid", "twclkd", "ttclid", "srsltid", "wbraid", "gbraid",
    "spm", "soc_src", "soc_trk", "s_kwcid", "_hsenc", "_hsmi", "mkt_tok", "scid",
    "dm_i", "epik", "rdt_cid", "li_fat_id",
    "igsh", "igshid", "mibextid", "rdid", "share_url", "sfnsn", "wtsid", "refid",
    "__cft__[0]", "__tn__", "paipv", "eav", "_rdr", "xmt", "slof", "hpir", "http_ref", "si", "g_st",
  ],
  hostParams: {
    "x.com": ["s", "t"],
    "twitter.com": ["s", "t"],
    "instagram.com": ["img_index", "igsi", "stkn", "mdxt", "rpxt", "bqrl", "jplx", "evlk", "__instagram_share_token__"],
  } as Record<string, string[]>,
}

/**
 * 補充清單：Trackless Links 篩選器裡 CleanURL v7 沒有的參數（2026-12-08 依 App 截圖整理）。
 * 和 TRACKING_RULES 分開放，之後換新版 CleanURL 規則時直接替換上面那段就好。
 */
export const EXTRA_GLOBAL_PARAMS = [
  // Trackless Links 內建（預設）
  "ef_id", "kclickid", "mkwid", "pcrid",
  "pk_campaign", "pk_kwd", "pk_medium", "pk_source",
  "redirect_log_mongo_id", "redirect_mongo_id", "sb_referer_host",
  "vero_conv", "vero_id", "wickedid", "zanpid",
  // 使用者在 Trackless Links 自訂
  "avpt", "lqvp",
]

const GLOBAL_PREFIXES = TRACKING_RULES.globalPrefixes
const GLOBAL_PARAMS = new Set([...TRACKING_RULES.globalParams, ...EXTRA_GLOBAL_PARAMS])

function hostMatches(host: string, domains: string[]): boolean {
  const h = host.toLowerCase()
  return domains.some((d) => h === d || h.endsWith("." + d))
}

const isYouTubeHost = (h: string) => hostMatches(h, ["youtube.com", "youtu.be"])

/** 只對特定網站移除的參數（含子網域，例如 mobile.x.com、www.instagram.com）。 */
function removableParams(host: string): Set<string> {
  const names = new Set<string>()
  for (const [domain, params] of Object.entries(TRACKING_RULES.hostParams)) {
    if (hostMatches(host, [domain])) params.forEach((name) => names.add(name))
  }
  return names
}

// ── 極簡 URL 解析（保留 query 原始順序與編碼）──────────────────

interface QueryItem {
  rawName: string
  rawValue: string
  hasValue: boolean
  /** 解碼後的小寫名稱，比對規則用 */
  name: string
}

interface ParsedURL {
  scheme: string
  authority: string
  path: string
  query?: string
  fragment?: string | null
  queryItems?: QueryItem[]
}

export function parseURL(str: string): ParsedURL | null {
  const m = String(str).match(/^([a-zA-Z][a-zA-Z0-9+.\-]*):\/\/([^/?#]*)([^?#]*)(?:\?([^#]*))?(?:#(.*))?$/)
  if (!m) return null
  return { scheme: m[1], authority: m[2], path: m[3] || "", query: m[4], fragment: m[5] }
}

export function hostOf(authority: string): string {
  const noUser = authority.includes("@") ? authority.split("@").pop() || "" : authority
  return noUser.split(":")[0]
}

function parseQuery(query: string | undefined): QueryItem[] {
  if (!query) return []
  return query.split("&").filter(Boolean).map((pair) => {
    const i = pair.indexOf("=")
    const rawName = i < 0 ? pair : pair.slice(0, i)
    const rawValue = i < 0 ? "" : pair.slice(i + 1)
    let name = rawName
    try { name = decodeURIComponent(rawName.replace(/\+/g, " ")) } catch (_) {}
    return { rawName, rawValue, hasValue: i >= 0, name: name.toLowerCase() }
  })
}

function decodeParamValue(v: string): string {
  try { return decodeURIComponent(v.replace(/\+/g, " ")) } catch (_) { return v }
}

const joinItems = (items: QueryItem[]) =>
  items.map((it) => (it.hasValue ? `${it.rawName}=${it.rawValue}` : it.rawName)).join("&")

function buildURL(p: ParsedURL): string {
  let out = p.scheme + "://" + p.authority + p.path
  if (p.queryItems) {
    // cleanURL 已整理過參數：空陣列代表 query 已清空，不輸出 "?"
    if (p.queryItems.length) out += "?" + joinItems(p.queryItems)
  } else if (p.query) {
    // 沒設 queryItems 就保留原始 query：resolveLocally 只改 host／path，
    // query 必須原樣通過（例如 photo.php?fbid=…&set=…），之後由 cleanURL 統一去追蹤碼。
    out += "?" + p.query
  }
  if (p.fragment != null) out += "#" + p.fragment
  return out
}

// ── 去追蹤碼 ─────────────────────────────────────────────────

export interface CleanResult {
  url: string
  /** 移除的參數數量 */
  removed: number
}

export function cleanURL(
  urlStr: string,
  opts: { keepYouTubeTimestamp?: boolean; keepFragment?: boolean } = {},
): CleanResult {
  const keepYT = opts.keepYouTubeTimestamp ?? true
  const p = parseURL(urlStr)
  if (!p) return { url: urlStr, removed: 0 }

  p.scheme = p.scheme.toLowerCase()
  p.authority = p.authority.toLowerCase()
  // CleanURL 原本一律丟掉 #；縮短網址要保留，否則 #gid=…、#/route 這類網址會壞掉
  if (!opts.keepFragment) p.fragment = null

  const host = hostOf(p.authority)
  const removable = new Set([...GLOBAL_PARAMS, ...removableParams(host)])
  const youtube = isYouTubeHost(host)

  let removed = 0
  const kept: QueryItem[] = []
  for (const it of parseQuery(p.query)) {
    if (youtube && it.name === "t") {
      if (keepYT) kept.push(it)
      else removed++
      continue
    }
    const tracking = removable.has(it.name) || GLOBAL_PREFIXES.some((pre) => it.name.startsWith(pre))
    if (tracking) removed++
    else kept.push(it)
  }
  p.query = undefined
  p.queryItems = kept
  return { url: buildURL(p), removed }
}

// ── Facebook 本機還原 ────────────────────────────────────────

const isRedirectHost = (h: string) => h === "l.facebook.com" || h === "lm.facebook.com"
const isFacebookHost = (h: string) =>
  h === "facebook.com" || h.endsWith(".facebook.com") || h === "fb.com" || h.endsWith(".fb.com")
const isFacebookWatchHost = (h: string) => h === "fb.watch" || h.endsWith(".fb.watch")

function isShareLinkPath(path: string): boolean {
  const p = path.toLowerCase()
  if (!p.startsWith("/share/")) return false
  return [...p.slice("/share/".length)].some((c) => c !== "/")
}

export interface LocalResolve {
  url: string
  /** 還需要連網讀轉址才能還原（/share/ 短網址、fb.watch、沒有 u 參數的外連） */
  needsNetwork: boolean
}

/**
 * 拆開 l.facebook.com 外連轉址、把 story.php／permalink.php 改成 /{作者}/posts/{貼文}。
 * 連網還原時如果落到登入頁（/login?next=…），也從 next 取回原本的網址。其他網址原樣回傳。
 */
export function resolveLocally(urlStr: string, depth = 0): LocalResolve {
  const p = parseURL(urlStr)
  if (!p) return { url: urlStr, needsNetwork: false }
  const host = hostOf(p.authority).toLowerCase()
  if (!host || !(isRedirectHost(host) || isFacebookHost(host) || isFacebookWatchHost(host))) {
    return { url: urlStr, needsNetwork: false }
  }

  if (isRedirectHost(host)) {
    if (depth < 3) {
      const u = parseQuery(p.query).find((it) => it.name === "u")
      if (u) {
        const inner = decodeParamValue(u.rawValue)
        if (parseURL(inner)) return resolveLocally(inner, depth + 1)
      }
    }
    return { url: urlStr, needsNetwork: true }
  }
  if (isFacebookWatchHost(host)) return { url: urlStr, needsNetwork: true }

  const lowerPath = p.path.toLowerCase()
  if (depth < 3 && (lowerPath.startsWith("/login") || lowerPath === "/checkpoint/")) {
    const next = parseQuery(p.query).find((it) => it.name === "next")
    const inner = next ? decodeParamValue(next.rawValue) : ""
    const innerParsed = parseURL(inner)
    if (innerParsed && isFacebookHost(hostOf(innerParsed.authority).toLowerCase())) return resolveLocally(inner, depth + 1)
  }

  p.scheme = "https"
  p.authority = "www.facebook.com"

  if (lowerPath === "/story.php" || lowerPath === "/permalink.php") {
    const items = parseQuery(p.query)
    const authorID = items.find((it) => it.name === "id")
    const postID = items.find((it) => it.name === "story_fbid")
    if (authorID && postID) {
      p.path = `/${decodeParamValue(authorID.rawValue)}/posts/${decodeParamValue(postID.rawValue)}`
      const remaining = items.filter((it) => it.name !== "id" && it.name !== "story_fbid")
      p.query = remaining.length ? joinItems(remaining) : undefined
    }
  }
  return { url: buildURL(p), needsNetwork: isShareLinkPath(p.path) }
}

/** 只做本機處理：還原 Facebook 外連，再去追蹤碼。YouTube 的 t（時間點）與 # 之後的內容都保留。 */
export function tidyURL(urlStr: string): CleanResult {
  return cleanURL(resolveLocally(urlStr).url, { keepYouTubeTimestamp: true, keepFragment: true })
}

// ── Threads 分享網址 ──────────────────────────────────────────
// Threads 的 /share/{code} 會 302 到 /@{帳號}/post/{id}，並附上 xmt／slof 追蹤參數。
// 只接受 Threads 自己的貼文路徑，避免把登入頁或其他頁面當成還原結果。

const isThreadsHost = (h: string) => hostMatches(h, ["threads.com", "threads.net"])

export function isThreadsShareLink(urlStr: string): boolean {
  const p = parseURL(urlStr)
  if (!p || !isThreadsHost(hostOf(p.authority))) return false
  const parts = p.path.split("/").filter(Boolean)
  return parts.length === 2 && parts[0].toLowerCase() === "share" && parts[1].length > 0
}

export function isThreadsPostLink(urlStr: string): boolean {
  const p = parseURL(urlStr)
  if (!p || !isThreadsHost(hostOf(p.authority))) return false
  const parts = p.path.split("/").filter(Boolean)
  return parts.length >= 3 && parts[0].startsWith("@") && parts[0].length > 1 &&
    parts[1].toLowerCase() === "post" && parts[2].length > 0
}

// ── 連網還原（讀轉址目的地）───────────────────────────────────

const MOBILE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"

function absolutize(loc: string, baseStr: string): string {
  if (/^https?:\/\//i.test(loc)) return loc
  const b = parseURL(baseStr)
  if (!b) return loc
  const origin = b.scheme + "://" + b.authority
  return loc.startsWith("/") ? origin + loc : origin + "/" + loc
}

function headerOf(response: any, name: string): string {
  const headers = response?.headers
  if (!headers) return ""
  try {
    if (typeof headers.get === "function") return String(headers.get(name) ?? "")
  } catch (_) {}
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === name.toLowerCase()) return String(headers[key] ?? "")
  }
  return ""
}

/**
 * 讀出轉址的目的地：先要求不跟隨轉址（manual），收到 3xx 就讀 Location；
 * 如果平台還是跟隨了轉址，改用回應的最終網址。失敗或逾時回傳 null。
 */
export async function requestLocation(urlStr: string, method: "HEAD" | "GET", seconds = 8): Promise<string | null> {
  let timer: any
  try {
    const response: any = await Promise.race([
      fetch(urlStr, { method, redirect: "manual", headers: { "User-Agent": MOBILE_UA }, timeout: seconds } as any),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("timeout")), seconds * 1000 + 1000) }),
    ])
    const status = Number(response?.status) || 0
    if (status >= 300 && status < 400) {
      const location = headerOf(response, "location")
      return location ? absolutize(location, urlStr) : null
    }
    const finalURL = typeof response?.url === "string" ? response.url : ""
    return finalURL && finalURL !== urlStr && /^https?:\/\//i.test(finalURL) ? finalURL : null
  } catch (_) {
    return null
  } finally {
    clearTimeout(timer)
  }
}

async function resolveFacebookViaNetwork(urlStr: string): Promise<string | null> {
  for (const method of ["HEAD", "GET"] as const) {
    const loc = await requestLocation(urlStr, method)
    if (loc) {
      const resolved = resolveLocally(loc).url
      if (resolved !== urlStr) return resolved
    }
  }
  return null
}

async function resolveThreadsViaNetwork(urlStr: string): Promise<string | null> {
  // Threads 對 HEAD／GET 都會回 302；保留 GET 後備以相容日後伺服器行為調整。
  for (const method of ["HEAD", "GET"] as const) {
    const loc = await requestLocation(urlStr, method)
    if (loc && isThreadsPostLink(loc)) return loc
  }
  return null
}

export interface ShortenClean extends CleanResult {
  /** 是否把分享短網址（Facebook／Threads）還原成原始網址 */
  resolved: boolean
}

/**
 * 縮短前的完整清理，流程和 CleanURL 相同：
 * Facebook 本機還原 →（需要時）連網還原 Facebook 分享連結 →（需要時）連網還原 Threads 分享連結 → 去追蹤碼。
 * 連不上網時就用本機處理的結果，不會中斷縮短。
 */
export async function cleanForShortening(urlStr: string, opts: { network?: boolean } = {}): Promise<ShortenClean> {
  const network = opts.network ?? true
  const local = resolveLocally(urlStr)
  let base = local.url
  let resolved = false
  if (network && local.needsNetwork) {
    const net = await resolveFacebookViaNetwork(base)
    if (net) {
      base = net
      resolved = true
    }
  }
  if (network && isThreadsShareLink(base)) {
    const net = await resolveThreadsViaNetwork(base)
    if (net) {
      base = net
      resolved = true
    }
  }
  const cleaned = cleanURL(base, { keepYouTubeTimestamp: true, keepFragment: true })
  return { ...cleaned, resolved }
}
