// Linkila 核心：API 請求、網域、短網址建立、網頁標題、設定與紀錄。
// API 金鑰只存在本機 Keychain，不會寫入 repo。
// 這個檔案不 import "scripting"，方便在 Node 直接測試。
//
// API 參考：https://app.linkila.com/integrations/api/v1/（OpenAPI：…/v1/openapi.json）
// - POST /quickGenerate：只有 targetURL 必填，可加 domainName、slug、title
// - GET /domains：帳號可用的網域（內建＋自訂），以 cursor 分頁
// - 驗證：Authorization: Bearer <API 金鑰>

import { cleanForShortening } from "./clean"

declare const Keychain: {
  get(key: string, options?: unknown): string | null
  set(key: string, value: string, options?: unknown): boolean
  remove(key: string, options?: unknown): boolean
}

declare const Storage: {
  get<T = unknown>(key: string): T | null
  set<T = unknown>(key: string, value: T): boolean
  remove(key: string): void
}

export const API_BASE = "https://app.linkila.com/integrations/api/v1"

const K_KEY = "linkila_api_key"
const SETTINGS_KEY = "linkila_settings_v1"
const HISTORY_KEY = "linkila_history_v1"
const DOMAINS_KEY = "linkila_domains_v1"

/** 本機保留的最近短網址筆數 */
export const HISTORY_LIMIT = 30

const MOBILE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"

// ── 錯誤 ─────────────────────────────────────────────────────

export type ErrorCode = "NO_KEY" | "NO_URL" | "AUTH" | "FORBIDDEN" | "RATE" | "INVALID" | "NETWORK" | "API"

export class LinkilaError extends Error {
  code: ErrorCode
  status: number
  constructor(code: ErrorCode, message: string, status = 0) {
    super(message)
    this.code = code
    this.status = status
  }
}

export function messageOf(error: unknown): string {
  if (error instanceof Error && error.message) return error.message
  return String(error || "未知錯誤")
}

// ── HTTP ─────────────────────────────────────────────────────

export interface HttpResult {
  status: number
  text: string
  json: any
  /** 429 時伺服器建議等待的秒數 */
  retryAfter: number
}

export function parseJSON(text: string): any {
  try { return JSON.parse(text) } catch (_) { return null }
}

function withTimeout<T>(promise: Promise<T>, ms: number, onTimeout: () => Error): Promise<T> {
  let timer: any
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => { timer = setTimeout(() => reject(onTimeout()), ms) }),
  ]).finally(() => clearTimeout(timer))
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

export async function http(
  method: "GET" | "POST",
  url: string,
  init: { headers?: Record<string, string>; body?: string; seconds?: number } = {},
): Promise<HttpResult> {
  const seconds = init.seconds ?? 10
  let response: any
  let text: string
  try {
    response = await withTimeout(
      fetch(url, { method, headers: init.headers ?? {}, body: init.body, timeout: seconds } as any),
      seconds * 1000 + 1000,
      () => new LinkilaError("NETWORK", "連線逾時，請稍後再試"),
    )
    text = String((await response.text()) ?? "")
  } catch (error) {
    if (error instanceof LinkilaError) throw error
    throw new LinkilaError("NETWORK", `網路連線失敗：${messageOf(error)}`)
  }
  return {
    status: Number(response.status) || 0,
    text,
    json: parseJSON(text),
    retryAfter: Number(headerOf(response, "Retry-After")) || 0,
  }
}

function authHeaders(key: string): Record<string, string> {
  return { Authorization: `Bearer ${key}`, Accept: "application/json" }
}

function serverMessage(json: any): string {
  const raw = json?.error?.message ?? json?.error ?? json?.message
  return typeof raw === "string" ? raw.trim() : ""
}

/** 把 HTTP 結果轉成錯誤；成功回傳 null。 */
export function apiError(res: HttpResult, what: string): LinkilaError | null {
  const message = serverMessage(res.json)
  if (res.status === 401) return new LinkilaError("AUTH", "API 金鑰無效，請到 Linkila Short 重新貼上", 401)
  if (res.status === 403) {
    return new LinkilaError("FORBIDDEN", message ? `${what}失敗：${message}` : `${what}失敗：帳號目前沒有權限（可能需要有效的訂閱）`, 403)
  }
  if (res.status === 429) {
    const wait = res.retryAfter > 0 ? `請 ${res.retryAfter} 秒後再試` : "請稍後再試"
    return new LinkilaError("RATE", `請求太頻繁，${wait}`, 429)
  }
  if (res.status >= 400 && res.status < 500) {
    return new LinkilaError("INVALID", message ? `${what}失敗：${message}` : `${what}失敗（HTTP ${res.status}）`, res.status)
  }
  if (res.status >= 500 || res.status < 200) {
    return new LinkilaError("API", message ? `${what}失敗：${message}` : `${what}失敗（HTTP ${res.status}）`, res.status)
  }
  if (!res.json || typeof res.json !== "object") return new LinkilaError("API", `${what}失敗：回應格式不符`, res.status)
  return null
}

// ── 本機資料 ──────────────────────────────────────────────────

function storageGet(key: string): any {
  try {
    const raw = Storage.get<any>(key)
    return typeof raw === "string" ? parseJSON(raw) : raw
  } catch (_) {
    return null
  }
}

function storageSet(key: string, value: unknown): void {
  try { Storage.set(key, JSON.stringify(value)) } catch (_) {}
}

function storageRemove(key: string): void {
  try { Storage.remove(key) } catch (_) {}
}

export function getKey(): string {
  try { return (Keychain.get(K_KEY) || "").trim() } catch (_) { return "" }
}

export function hasKey(): boolean {
  return getKey() !== ""
}

/** 去掉貼上時多出的空白、換行與 Bearer 前綴；格式不對回傳空字串。 */
export function normalizeKey(input: string): string {
  const key = String(input || "").trim().replace(/^bearer\s+/i, "").trim()
  return /^[A-Za-z0-9._~+/=:-]{8,512}$/.test(key) ? key : ""
}

/** 儲存新金鑰；換金鑰時清掉舊帳號的網域快取。回傳 false 代表格式不對。 */
export function saveKey(input: string): boolean {
  const key = normalizeKey(input)
  if (!key) return false
  Keychain.set(K_KEY, key)
  storageRemove(DOMAINS_KEY)
  return true
}

export function clearAll(): void {
  try { Keychain.remove(K_KEY) } catch (_) {}
  for (const key of [SETTINGS_KEY, HISTORY_KEY, DOMAINS_KEY]) storageRemove(key)
}

// ── 設定 ─────────────────────────────────────────────────────

export interface Settings {
  /** 分享時可選的網域；勾 2 個以上會跳選單，1 個直接用，空陣列＝自動（優先用驗證過的自訂網域） */
  domains: string[]
  /** 縮短前先去除追蹤碼 */
  clean: boolean
  /** 抓網頁標題當作連結標題 */
  fetchTitle: boolean
  /** 每次詢問自訂短碼 */
  askSlug: boolean
}

export const DEFAULT_SETTINGS: Settings = { domains: [], clean: true, fetchTitle: true, askSlug: false }

/** 1.0.0 存的是單一網域 domain（null＝自動、""＝Linkila 預設），轉成 domains 陣列。 */
function readDomains(s: any): string[] {
  if (Array.isArray(s.domains)) {
    return [...new Set<string>(s.domains.filter((d: unknown) => typeof d === "string" && d))]
  }
  return typeof s.domain === "string" && s.domain ? [s.domain] : []
}

export function getSettings(): Settings {
  const raw = storageGet(SETTINGS_KEY)
  const s = raw && typeof raw === "object" ? raw : {}
  return {
    domains: readDomains(s),
    clean: typeof s.clean === "boolean" ? s.clean : DEFAULT_SETTINGS.clean,
    fetchTitle: typeof s.fetchTitle === "boolean" ? s.fetchTitle : DEFAULT_SETTINGS.fetchTitle,
    askSlug: typeof s.askSlug === "boolean" ? s.askSlug : DEFAULT_SETTINGS.askSlug,
  }
}

export function saveSettings(patch: Partial<Settings>): Settings {
  const next = { ...getSettings(), ...patch }
  storageSet(SETTINGS_KEY, next)
  return next
}

/** 勾選／取消勾選一個網域，回傳新的 domains。 */
export function toggleDomain(domains: string[], name: string): string[] {
  return domains.includes(name) ? domains.filter((d) => d !== name) : [...domains, name]
}

// ── 網域 ─────────────────────────────────────────────────────

export interface Domain {
  name: string
  builtIn: boolean
  verified: boolean
}

export function getCachedDomains(): Domain[] {
  const raw = storageGet(DOMAINS_KEY)
  return Array.isArray(raw) ? raw.filter((d) => d && typeof d.name === "string") : []
}

/** 讀取帳號可用的網域（最多翻 5 頁），自訂網域排前面，並存成快取。 */
export async function listDomains(key = getKey()): Promise<Domain[]> {
  if (!key) throw new LinkilaError("NO_KEY", "還沒設定 Linkila API 金鑰")
  const domains: Domain[] = []
  let cursor = ""
  for (let page = 0; page < 5; page++) {
    const url = `${API_BASE}/domains${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`
    const res = await http("GET", url, { headers: authHeaders(key) })
    const error = apiError(res, "讀取網域")
    if (error) throw error
    for (const d of Array.isArray(res.json.data) ? res.json.data : []) {
      if (d && typeof d.name === "string" && d.name) {
        domains.push({ name: d.name, builtIn: !!d.isBuiltIn, verified: d.verified !== false })
      }
    }
    const next = res.json.pageInfo?.nextCursor
    if (!res.json.pageInfo?.hasNextPage || !next) break
    cursor = String(next)
  }
  domains.sort((a, b) => Number(a.builtIn) - Number(b.builtIn))
  storageSet(DOMAINS_KEY, domains)
  return domains
}

/** 自動模式用：第一個已驗證的自訂網域，沒有就用 Linkila 預設（空字串）。 */
export function autoDomain(domains: Domain[]): string {
  return domains.find((d) => !d.builtIn && d.verified)?.name ?? ""
}

/**
 * 這次可以選的網域，依帳號網域的順序（自訂網域在前）。
 * 沒勾任何網域時用自動模式：只有一個選項，或空陣列（交給 Linkila 預設網域）。
 */
export function domainChoices(settings: Settings, domains: Domain[] = getCachedDomains()): string[] {
  if (!settings.domains.length) {
    const auto = autoDomain(domains)
    return auto ? [auto] : []
  }
  const order = domains.map((d) => d.name)
  const rank = (name: string) => {
    const i = order.indexOf(name)
    return i < 0 ? order.length : i
  }
  return [...settings.domains].sort((a, b) => rank(a) - rank(b))
}

// ── 輸入網址 ──────────────────────────────────────────────────

export function isWebURL(text: string): boolean {
  return /^https?:\/\/[^\s/?#]+[^\s]*$/i.test(String(text || "").trim())
}

export function extractFirstURL(text: unknown): string | null {
  if (text == null) return null
  const m = String(text).match(/https?:\/\/[^\s"'<>]+/i)
  return m ? m[0] : null
}

export interface InputSources {
  urls?: string[] | null
  texts?: string[] | null
  shortcut?: { type?: string; value?: unknown } | null
  clipboard?: string | null
}

/** 依序找：分享的網址 → 分享的文字 → 捷徑參數 → 剪貼簿。 */
export function pickInputURL(src: InputSources): string | null {
  for (const url of src.urls ?? []) {
    const found = extractFirstURL(url)
    if (found) return found
  }
  if (src.texts?.length) {
    const found = extractFirstURL(src.texts.join("\n"))
    if (found) return found
  }
  const value = src.shortcut?.value
  if (value != null) {
    const found = extractFirstURL(typeof value === "string" ? value : JSON.stringify(value))
    if (found) return found
  }
  return extractFirstURL(src.clipboard)
}

/** 自訂短碼：去掉空白與開頭斜線；留空回傳 ""（交給 Linkila 隨機產生），含不允許的字元回傳 null。 */
export function normalizeSlug(input: string | null | undefined): string | null {
  const slug = String(input ?? "").trim().replace(/^\/+/, "")
  if (!slug) return ""
  return /^[A-Za-z0-9._~-]{1,100}$/.test(slug) ? slug : null
}

// ── 網頁標題 ──────────────────────────────────────────────────

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'",
}

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+|#39);/gi, (all, name: string) => {
    const lower = name.toLowerCase()
    if (lower in NAMED_ENTITIES) return NAMED_ENTITIES[lower]
    if (lower.startsWith("#x")) {
      const code = parseInt(lower.slice(2), 16)
      return Number.isFinite(code) ? String.fromCodePoint(code) : all
    }
    if (lower.startsWith("#")) {
      const code = parseInt(lower.slice(1), 10)
      return Number.isFinite(code) ? String.fromCodePoint(code) : all
    }
    return all
  })
}

/** 優先用 <title>，沒有再用 og:title；最多 200 字。 */
export function parseTitle(html: string): string {
  const head = String(html || "").slice(0, 300_000)
  const fromTitle = head.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? ""
  let title = decodeEntities(fromTitle).replace(/\s+/g, " ").trim()
  if (!title) {
    const og =
      head.match(/<meta[^>]+property=["']og:title["'][^>]*content=["']([^"']*)["']/i)?.[1] ??
      head.match(/<meta[^>]+content=["']([^"']*)["'][^>]*property=["']og:title["']/i)?.[1] ??
      ""
    title = decodeEntities(og).replace(/\s+/g, " ").trim()
  }
  return title.length > 200 ? `${title.slice(0, 199)}…` : title
}

/** 抓不到或逾時都回傳空字串，不影響建立短網址。 */
export async function fetchPageTitle(url: string, seconds = 5): Promise<string> {
  try {
    const res = await http("GET", url, {
      headers: { "User-Agent": MOBILE_UA, Accept: "text/html,application/xhtml+xml" },
      seconds,
    })
    if (res.status < 200 || res.status >= 300) return ""
    return parseTitle(res.text)
  } catch (_) {
    return ""
  }
}

// ── 建立短網址 ────────────────────────────────────────────────

export interface ShortLink {
  id: string
  shortUrl: string
  target: string
  title: string
  createdAt: number
}

/** 回應可能有多個短網址；有指定網域就挑那個網域的，否則取第一個。 */
export function pickShortUrl(data: any, domain = ""): string {
  const list: any[] = Array.isArray(data?.shortUrls) ? data.shortUrls : []
  const want = domain.toLowerCase()
  const match = want
    ? list.find((s) => String(s?.domain?.name ?? "").toLowerCase() === want || hostOfURL(s?.url) === want)
    : null
  const url = (match ?? list[0])?.url
  return typeof url === "string" ? url : ""
}

function hostOfURL(url: unknown): string {
  const m = String(url ?? "").match(/^https?:\/\/([^/?#:]+)/i)
  return m ? m[1].toLowerCase() : ""
}

export async function createShortLink(
  input: { target: string; domain?: string; slug?: string; title?: string },
  key = getKey(),
  now = Date.now(),
): Promise<ShortLink> {
  if (!key) throw new LinkilaError("NO_KEY", "還沒設定 Linkila API 金鑰，請先開啟 Linkila Short 貼上金鑰")
  const body: Record<string, string> = { targetURL: input.target }
  if (input.domain) body.domainName = input.domain
  if (input.slug) body.slug = input.slug
  if (input.title) body.title = input.title

  const res = await http("POST", `${API_BASE}/quickGenerate`, {
    headers: { ...authHeaders(key), "Content-Type": "application/json" },
    body: JSON.stringify(body),
    seconds: 15,
  })
  const error = apiError(res, "建立短網址")
  if (error) throw error
  const data = res.json.data ?? res.json
  const shortUrl = pickShortUrl(data, input.domain)
  if (!shortUrl) throw new LinkilaError("API", "建立短網址失敗：回應裡沒有短網址", res.status)
  return {
    id: String(data.id ?? ""),
    shortUrl,
    target: String(data.defaultDestinationURL || input.target),
    title: String(data.title ?? input.title ?? ""),
    createdAt: now,
  }
}

export interface ShortenResult extends ShortLink {
  /** 縮短前移除的追蹤參數數量 */
  removed: number
  /** 縮短前把 Facebook／Threads 分享連結還原成原始網址 */
  resolved: boolean
}

/** 通知與 App 頁面用：「已還原分享連結、去除 2 個追蹤參數」，沒有清理回傳空字串。 */
export function cleanSummary(result: { removed: number; resolved: boolean }): string {
  const parts: string[] = []
  if (result.resolved) parts.push("已還原分享連結")
  if (result.removed > 0) parts.push(`${parts.length ? "" : "已"}去除 ${result.removed} 個追蹤參數`)
  return parts.join("、")
}

/**
 * 完整流程：檢查 → 清理網址（同 CleanURL：還原分享連結、去追蹤碼）→ 抓標題 → 建立短網址 → 寫入紀錄。
 * 沒指定 domain 就用第一個可選網域。
 */
export async function shorten(
  rawURL: string,
  opts: { slug?: string; domain?: string; settings?: Settings; now?: number } = {},
): Promise<ShortenResult> {
  const settings = opts.settings ?? getSettings()
  const key = getKey()
  if (!key) throw new LinkilaError("NO_KEY", "還沒設定 Linkila API 金鑰，請先開啟 Linkila Short 貼上金鑰")
  const raw = String(rawURL || "").trim()
  if (!isWebURL(raw)) throw new LinkilaError("NO_URL", "只能縮短 http 或 https 開頭的網址")

  let target = raw
  let removed = 0
  let resolved = false
  if (settings.clean) {
    const cleaned = await cleanForShortening(raw)
    if (isWebURL(cleaned.url)) {
      target = cleaned.url
      removed = cleaned.removed
      resolved = cleaned.resolved
    }
  }
  const title = settings.fetchTitle ? await fetchPageTitle(target) : ""
  const link = await createShortLink(
    { target, domain: opts.domain ?? domainChoices(settings)[0] ?? "", slug: opts.slug || undefined, title: title || undefined },
    key,
    opts.now,
  )
  addHistory(link)
  return { ...link, removed, resolved }
}

// ── 紀錄 ─────────────────────────────────────────────────────

export function getHistory(): ShortLink[] {
  const raw = storageGet(HISTORY_KEY)
  return Array.isArray(raw) ? raw.filter((x) => x && typeof x.shortUrl === "string") : []
}

export function addHistory(link: ShortLink): void {
  const rest = getHistory().filter((x) => x.shortUrl !== link.shortUrl)
  storageSet(HISTORY_KEY, [link, ...rest].slice(0, HISTORY_LIMIT))
}

export function removeHistory(shortUrl: string): void {
  storageSet(HISTORY_KEY, getHistory().filter((x) => x.shortUrl !== shortUrl))
}

export function clearHistory(): void {
  storageRemove(HISTORY_KEY)
}

// ── 顯示 ─────────────────────────────────────────────────────

const TAIPEI_OFFSET = 8 * 3600_000

/** 今天顯示「HH:mm」，今年顯示「M/D HH:mm」，更早顯示「YYYY/M/D」（台灣時間）。 */
export function fmtTime(ts: number, now = Date.now()): string {
  const d = new Date(ts + TAIPEI_OFFSET)
  const n = new Date(now + TAIPEI_OFFSET)
  const hm = `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`
  const sameYear = d.getUTCFullYear() === n.getUTCFullYear()
  const sameDay = sameYear && d.getUTCMonth() === n.getUTCMonth() && d.getUTCDate() === n.getUTCDate()
  if (sameDay) return hm
  if (sameYear) return `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${hm}`
  return `${d.getUTCFullYear()}/${d.getUTCMonth() + 1}/${d.getUTCDate()}`
}

/** 去掉 https:// 方便閱讀 */
export function displayURL(url: string): string {
  return String(url || "").replace(/^https?:\/\//i, "")
}
