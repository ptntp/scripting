// 縮短前先去除追蹤碼：移植自 Scriptable 的 CleanURL（TrackingParamRules／URLNormalizer.clean／resolveLocally）。
// 只做本機處理，不連網：Facebook 的 /share/ 短網址與 Threads 的 /share/ 網址會原樣保留，
// 縮短後一樣能用，只是不會先還原成貼文網址。
// 這個檔案不 import "scripting"，方便在 Node 直接測試。

// ── 追蹤參數規則 ─────────────────────────────────────────────

const GLOBAL_PREFIXES = ["utm_"]
const GLOBAL_PARAMS = new Set([
  "fbclid", "gclid", "dclid", "msclkid",
  "mc_eid",
  "ref", "ref_src", "ref_url", "_ga",
  "igsh", "igshid",
  "mibextid", "rdid", "share_url", "sfnsn", "wtsid", "refid",
  "__cft__[0]", "__tn__", "paipv", "eav", "_rdr",
  "xmt", "slof",
  "si",
])

function hostMatches(host: string, domains: string[]): boolean {
  const h = host.toLowerCase()
  return domains.some((d) => h === d || h.endsWith("." + d))
}

const isX = (h: string) => hostMatches(h, ["x.com", "twitter.com"])
const isInstagram = (h: string) => hostMatches(h, ["instagram.com"])
const isYouTubeHost = (h: string) => hostMatches(h, ["youtube.com", "youtu.be"])

function removableParams(host: string): Set<string> {
  if (isX(host)) return new Set(["s", "t"])
  if (isInstagram(host)) return new Set(["img_index"])
  return new Set()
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

/** 拆開 l.facebook.com 外連轉址、把 story.php／permalink.php 改成 /{作者}/posts/{貼文}；其他網址原樣回傳。 */
export function resolveLocally(urlStr: string, depth = 0): string {
  const p = parseURL(urlStr)
  if (!p) return urlStr
  const host = hostOf(p.authority).toLowerCase()
  if (!host || !(isRedirectHost(host) || isFacebookHost(host))) return urlStr

  if (isRedirectHost(host)) {
    if (depth < 3) {
      const u = parseQuery(p.query).find((it) => it.name === "u")
      if (u) {
        const inner = decodeParamValue(u.rawValue)
        if (parseURL(inner)) return resolveLocally(inner, depth + 1)
      }
    }
    return urlStr
  }

  p.scheme = "https"
  p.authority = "www.facebook.com"

  const lowerPath = p.path.toLowerCase()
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
  return buildURL(p)
}

/** 先還原 Facebook 外連，再去追蹤碼。YouTube 的 t（時間點）與 # 之後的內容都保留。 */
export function tidyURL(urlStr: string): CleanResult {
  return cleanURL(resolveLocally(urlStr), { keepYouTubeTimestamp: true, keepFragment: true })
}
