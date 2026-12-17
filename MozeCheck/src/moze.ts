// MOZE 每日簽到核心：解析貼上的請求標頭、送出簽到、保存今日狀態。
// API 取自 MOZE 4.4.5 的實際請求：POST https://sync.moze.app/api/v1/check-ins
// session-token、uuid、identity-token 只存在本機 Keychain，不會寫入 repo。
// 這個檔案不 import "scripting"，方便在 Node 直接測試。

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

export const CHECK_IN_URL = "https://sync.moze.app/api/v1/check-ins"
export const DEFAULT_UA = "MOZE-SwiftUI/4.4.5 (app.moze; build:4; iOS 27.3.0) Alamofire/5.0.0"
const ACCEPT_LANGUAGE = "zh-Hant-TW;q=1.0, zh-Hans-TW;q=0.9, en-TW;q=0.8"

const K_SESSION = "moze_session_token"
const K_UUID = "moze_uuid"
const K_IDENTITY = "moze_identity_token"
const K_UA = "moze_user_agent"
const STATE_KEY = "moze_state_v1"

export const MIN = 60_000
const DAY = 24 * 3600_000
/** 簽到失敗後多久再自動重試 */
export const RETRY_AFTER = 15 * MIN

// ── 錯誤 ─────────────────────────────────────────────────────

export type ErrorCode = "NO_CREDENTIALS" | "AUTH" | "NETWORK" | "API"

export class MozeError extends Error {
  code: ErrorCode
  constructor(code: ErrorCode, message: string) {
    super(message)
    this.code = code
  }
}

export function messageOf(error: unknown): string {
  if (error instanceof MozeError) return error.message
  if (error instanceof Error && error.message) return error.message
  return String(error || "未知錯誤")
}

// ── 日期（MOZE 以手機的當地日期簽到，出國也跟著手機時區）──────────────

/** 手機目前的 UTC 時差（分鐘），台灣是 480 */
export function deviceOffset(ts: number = Date.now()): number {
  const offset = -new Date(ts).getTimezoneOffset()
  return Number.isFinite(offset) ? offset : 480
}

/** 當地日期 YYYY-MM-DD */
export function localDate(ts: number = Date.now(), offset: number = deviceOffset(ts)): string {
  return new Date(ts + offset * MIN).toISOString().slice(0, 10)
}

/** 下一個當地午夜的時間戳 */
export function nextLocalMidnight(ts: number = Date.now(), offset: number = deviceOffset(ts)): number {
  const shift = offset * MIN
  return (Math.floor((ts + shift) / DAY) + 1) * DAY - shift
}

// ── 憑證 ─────────────────────────────────────────────────────

export type Credentials = {
  sessionToken: string
  uuid: string
  /** Apple 登入的 JWT；MOZE 每次請求都會帶，過期了伺服器也接受 */
  identityToken: string
  userAgent: string
}

const SESSION_RE = "[A-Za-z0-9_-]{16,256}"
const UUID_RE = "[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}"
const JWT_RE = "[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+"
const UA_RE = "MOZE[^\\r\\n\"'\\\\]*"

const whole = (pattern: string) => new RegExp(`^${pattern}$`)

export function normalizeSessionToken(input: string): string {
  const value = String(input || "").trim()
  return whole(SESSION_RE).test(value) ? value : ""
}

export function normalizeUuid(input: string): string {
  const value = String(input || "").trim()
  return whole(UUID_RE).test(value) ? value.toUpperCase() : ""
}

export function normalizeIdentityToken(input: string): string {
  const value = String(input || "").trim()
  return whole(JWT_RE).test(value) ? value : ""
}

function headerValue(text: string, name: string, valuePattern: string): string {
  const escaped = name.replace(/-/g, "\\-")
  const patterns = [
    // HAR：{"name":"session-token","value":"…"}
    new RegExp(`"name"\\s*:\\s*"${escaped}"\\s*,\\s*"value"\\s*:\\s*"(${valuePattern})"`, "i"),
    // 原始標頭、cURL 的 -H 'name: value'、JSON 物件 "name": "value"
    new RegExp(`(?:^|[^A-Za-z0-9-])${escaped}["']?\\s*[:=]\\s*["']?(${valuePattern})`, "im"),
  ]
  for (const re of patterns) {
    const match = text.match(re)
    if (match) return match[1].trim()
  }
  return ""
}

/**
 * 從貼上的文字找出 MOZE 的驗證標頭。支援 Surge 請求詳情的標頭文字、cURL、HAR，
 * 以及 Surge 匯出的 model.json（標頭裡的換行是 \r\n 字元）。找不到的欄位不會出現在結果中。
 */
export function parseHeaders(text: string): Partial<Credentials> {
  const source = String(text || "").replace(/\\r\\n|\\n|\\r/g, "\n").replace(/\\\//g, "/")
  const found: Partial<Credentials> = {}
  const session = headerValue(source, "session-token", SESSION_RE)
  const uuid = headerValue(source, "uuid", UUID_RE)
  const identity = headerValue(source, "identity-token", JWT_RE)
  const ua = headerValue(source, "user-agent", UA_RE)
  if (session) found.sessionToken = session
  if (uuid) found.uuid = uuid.toUpperCase()
  if (identity) found.identityToken = identity
  if (ua) found.userAgent = ua
  return found
}

const keychainGet = (key: string) => {
  try { return Keychain.get(key) || "" } catch (_) { return "" }
}

export function getCredentials(): Credentials | null {
  const sessionToken = normalizeSessionToken(keychainGet(K_SESSION))
  const uuid = normalizeUuid(keychainGet(K_UUID))
  if (!sessionToken || !uuid) return null
  return {
    sessionToken,
    uuid,
    identityToken: normalizeIdentityToken(keychainGet(K_IDENTITY)),
    userAgent: keychainGet(K_UA) || DEFAULT_UA,
  }
}

export function hasCredentials(): boolean {
  return getCredentials() !== null
}

/** 設定頁顯示用（不回傳完整 token） */
export function getSavedInfo(): { session: string; uuid: string; hasIdentity: boolean; userAgent: string } {
  const session = normalizeSessionToken(keychainGet(K_SESSION))
  return {
    session: session ? `…${session.slice(-4)}` : "",
    uuid: normalizeUuid(keychainGet(K_UUID)),
    hasIdentity: !!normalizeIdentityToken(keychainGet(K_IDENTITY)),
    userAgent: keychainGet(K_UA),
  }
}

/**
 * 儲存憑證；沒給的欄位沿用原值。給了但格式不對會丟出錯誤，整批都不儲存。
 * 換了 session-token 或 uuid 時清掉「憑證失效」，讓小工具恢復自動簽到。
 */
export function saveCredentials(input: Partial<Credentials>): void {
  const next: Partial<Credentials> = {}
  if (input.sessionToken !== undefined && input.sessionToken.trim() !== "") {
    next.sessionToken = normalizeSessionToken(input.sessionToken)
    if (!next.sessionToken) throw new MozeError("NO_CREDENTIALS", "session-token 格式不正確")
  }
  if (input.uuid !== undefined && input.uuid.trim() !== "") {
    next.uuid = normalizeUuid(input.uuid)
    if (!next.uuid) throw new MozeError("NO_CREDENTIALS", "uuid 格式不正確（應為 8-4-4-4-12 的十六進位）")
  }
  if (input.identityToken !== undefined && input.identityToken.trim() !== "") {
    next.identityToken = normalizeIdentityToken(input.identityToken)
    if (!next.identityToken) throw new MozeError("NO_CREDENTIALS", "identity-token 格式不正確")
  }
  const ua = String(input.userAgent ?? "").trim()
  if (ua && /^MOZE/i.test(ua)) next.userAgent = ua

  const session = next.sessionToken ?? normalizeSessionToken(keychainGet(K_SESSION))
  const uuid = next.uuid ?? normalizeUuid(keychainGet(K_UUID))
  if (!session) throw new MozeError("NO_CREDENTIALS", "缺少 session-token")
  if (!uuid) throw new MozeError("NO_CREDENTIALS", "缺少 uuid")

  const changed = (next.sessionToken && next.sessionToken !== keychainGet(K_SESSION))
    || (next.uuid && next.uuid !== normalizeUuid(keychainGet(K_UUID)))
  if (next.sessionToken) Keychain.set(K_SESSION, next.sessionToken)
  if (next.uuid) Keychain.set(K_UUID, next.uuid)
  if (next.identityToken) Keychain.set(K_IDENTITY, next.identityToken)
  if (next.userAgent) Keychain.set(K_UA, next.userAgent)

  const state = getState()
  if (changed && state && !state.signed && state.errorCode) {
    patchState({ error: undefined, errorCode: undefined, checkedAt: 0 })
  }
}

/** 清除所有本機資料（憑證與狀態） */
export function clearAll(): void {
  for (const key of [K_SESSION, K_UUID, K_IDENTITY, K_UA]) {
    try { Keychain.remove(key) } catch (_) {}
  }
  try { Storage.remove(STATE_KEY) } catch (_) {}
}

// ── HTTP ─────────────────────────────────────────────────────

function withTimeout<T>(promise: Promise<T>, ms: number, onTimeout: () => Error): Promise<T> {
  let timer: any
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => { timer = setTimeout(() => reject(onTimeout()), ms) }),
  ]).finally(() => clearTimeout(timer))
}

export function parseJSON(text: string): any {
  try { return JSON.parse(text) } catch (_) { return null }
}

export function apiMessage(json: any): string {
  if (!json || typeof json !== "object") return ""
  const candidates = [json.error?.message, json.error, json.message, json.msg, json.errors?.[0]?.message, json.errors?.[0]]
  for (const value of candidates) if (typeof value === "string" && value.trim()) return value.trim()
  return ""
}

const toCount = (value: unknown) => {
  const n = Number(value)
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0
}

export type CheckInResult = {
  date: string
  /** true＝這次才簽到；false＝今天已經簽過（重複送出不會出錯） */
  isFirstToday: boolean
  currentStreak: number
  longestStreak: number
  grantedStars: number
  grantReasons: string[]
  daysToNextReward: number
  nextRewardStars: number
  pendingRewards: number
  starBalance: number
}

export function parseResult(json: any): CheckInResult | null {
  if (!json || typeof json !== "object" || typeof json.date !== "string") return null
  return {
    date: json.date,
    isFirstToday: json.isFirstToday === true,
    currentStreak: toCount(json.currentStreak),
    longestStreak: toCount(json.longestStreak),
    grantedStars: toCount(json.grantedStars),
    grantReasons: Array.isArray(json.grantReasons)
      ? json.grantReasons.map((r: any) => (typeof r === "string" ? r : r?.reason ?? r?.name ?? "")).filter(Boolean).map(String)
      : [],
    daysToNextReward: toCount(json.daysToNextReward),
    nextRewardStars: toCount(json.nextRewardStars),
    pendingRewards: Array.isArray(json.pendingRewards) ? json.pendingRewards.length : toCount(json.pendingRewards),
    starBalance: toCount(json.starBalance),
  }
}

/** 送出今天的簽到。今天已簽過也會成功，回傳 isFirstToday: false。 */
export async function postCheckIn(creds: Credentials, now: number = Date.now(), offset: number = deviceOffset(now)): Promise<CheckInResult> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "*/*",
    "Accept-Language": ACCEPT_LANGUAGE,
    "User-Agent": creds.userAgent || DEFAULT_UA,
    uuid: creds.uuid,
    "session-token": creds.sessionToken,
  }
  if (creds.identityToken) headers["identity-token"] = creds.identityToken
  const body = JSON.stringify({ localDate: localDate(now, offset), source: "manual", utcOffsetMinutes: offset })

  let status = 0
  let text = ""
  try {
    const response: any = await withTimeout(
      fetch(CHECK_IN_URL, { method: "POST", headers, body, timeout: 15 } as any),
      16_000,
      () => new MozeError("NETWORK", "連線逾時"),
    )
    status = Number(response.status) || 0
    text = String((await response.text()) ?? "")
  } catch (error) {
    if (error instanceof MozeError) throw error
    throw new MozeError("NETWORK", "網路連線失敗")
  }

  const json = parseJSON(text)
  if (status === 401 || status === 403) {
    throw new MozeError("AUTH", "憑證失效，請重新抓包並貼上請求標頭")
  }
  const result = status >= 200 && status < 300 ? parseResult(json) : null
  if (result) return result
  throw new MozeError("API", apiMessage(json) || `簽到失敗（HTTP ${status}）`)
}

// ── 每日狀態（存在 Storage，小工具、App、捷徑共用）──────────────────

export type DayState = {
  /** 當地日期 YYYY-MM-DD */
  date: string
  signed: boolean
  /** 最後一次檢查（成功或失敗）的時間 */
  checkedAt: number
  /** 伺服器回傳 isFirstToday 的時間（這支腳本幫你簽到的時刻） */
  signedAt?: number
  streak: number
  longest: number
  stars: number
  /** 今天簽到獲得的星星 */
  granted: number
  grantReasons?: string[]
  nextRewardDays: number
  nextRewardStars: number
  pending: number
  error?: string
  errorCode?: ErrorCode
}

export function getState(): DayState | null {
  try {
    const raw = Storage.get<any>(STATE_KEY)
    const value = typeof raw === "string" ? parseJSON(raw) : raw
    if (!value || typeof value !== "object" || typeof value.date !== "string") return null
    const state: DayState = {
      date: value.date,
      signed: value.signed === true,
      checkedAt: Number(value.checkedAt) || 0,
      streak: toCount(value.streak),
      longest: toCount(value.longest),
      stars: toCount(value.stars),
      granted: toCount(value.granted),
      nextRewardDays: toCount(value.nextRewardDays),
      nextRewardStars: toCount(value.nextRewardStars),
      pending: toCount(value.pending),
    }
    if (Number(value.signedAt) > 0) state.signedAt = Number(value.signedAt)
    if (Array.isArray(value.grantReasons) && value.grantReasons.length) state.grantReasons = value.grantReasons.map(String)
    if (typeof value.error === "string" && value.error) state.error = value.error
    if (typeof value.errorCode === "string") state.errorCode = value.errorCode as ErrorCode
    return state
  } catch (_) {
    return null
  }
}

/**
 * 合併寫入今天的狀態（寫入前重新讀一次，避免小工具、App、捷徑同時執行時互相覆蓋）。
 * 換日時只沿用最長連續與星星餘額。值為 undefined 的欄位代表清除。
 */
export function patchState(patch: Partial<DayState>, now: number = Date.now()): DayState {
  const today = localDate(now)
  const current = getState()
  const base: DayState = current && current.date === today
    ? current
    : {
        date: today, signed: false, checkedAt: 0, streak: 0, granted: 0, pending: 0,
        longest: current?.longest ?? 0, stars: current?.stars ?? 0,
        nextRewardDays: 0, nextRewardStars: 0,
      }
  const next: any = { ...base, ...patch, date: today }
  for (const key of Object.keys(next)) if (next[key] === undefined) delete next[key]
  try { Storage.set(STATE_KEY, JSON.stringify(next)) } catch (_) {}
  return next as DayState
}

export function resultPatch(result: CheckInResult, now: number = Date.now()): Partial<DayState> {
  const patch: Partial<DayState> = {
    signed: true,
    checkedAt: now,
    streak: result.currentStreak,
    longest: result.longestStreak,
    stars: result.starBalance,
    nextRewardDays: result.daysToNextReward,
    nextRewardStars: result.nextRewardStars,
    pending: result.pendingRewards,
    error: undefined,
    errorCode: undefined,
  }
  // 重複送出時伺服器回 grantedStars 0，保留第一次的獲得紀錄
  if (result.isFirstToday) {
    patch.signedAt = now
    patch.granted = result.grantedStars
    patch.grantReasons = result.grantReasons.length ? result.grantReasons : undefined
  }
  return patch
}

export function errorPatch(error: unknown, now: number = Date.now()): Partial<DayState> {
  const code: ErrorCode = error instanceof MozeError ? error.code : "API"
  return { checkedAt: now, error: messageOf(error), errorCode: code }
}

/** 簽到並寫入狀態。不會丟出例外：失敗原因寫在回傳狀態的 error。 */
export async function runCheckIn(now: number = Date.now()): Promise<DayState> {
  try {
    const creds = getCredentials()
    if (!creds) throw new MozeError("NO_CREDENTIALS", "尚未設定憑證")
    const result = await postCheckIn(creds, now)
    return patchState(resultPatch(result, now), now)
  } catch (error) {
    return patchState(errorPatch(error, now), now)
  }
}

/**
 * 背景是否該簽到：今天簽過就不用；憑證有問題時等使用者處理；其他失敗 15 分鐘後再試。
 */
export function needsRun(state: DayState | null, now: number = Date.now()): boolean {
  if (!state || state.date !== localDate(now)) return true
  if (state.signed) return false
  if (state.errorCode === "AUTH" || state.errorCode === "NO_CREDENTIALS") return false
  return now - state.checkedAt >= RETRY_AFTER
}

/** 小工具與捷徑用：需要時才送出簽到 */
export async function autoCheckIn(now: number = Date.now()): Promise<DayState | null> {
  if (!hasCredentials()) return getState()
  const state = getState()
  return needsRun(state, now) ? runCheckIn(now) : state
}

// ── 顯示 ─────────────────────────────────────────────────────

export type WidgetState =
  | { kind: "setup" }
  | { kind: "signed"; state: DayState }
  | { kind: "unsigned" }
  | { kind: "error"; message: string }

export function widgetStateOf(state: DayState | null, configured: boolean, now: number = Date.now()): WidgetState {
  if (!configured) return { kind: "setup" }
  if (!state || state.date !== localDate(now)) return { kind: "unsigned" }
  if (state.signed) return { kind: "signed", state }
  if (state.error) return { kind: "error", message: state.error }
  return { kind: "unsigned" }
}

/** 下次小工具更新時間：簽好了就等明天 00:05，沒簽好 15 分鐘後再試 */
export function nextReload(state: DayState | null, configured: boolean, now: number = Date.now()): number {
  const tomorrow = nextLocalMidnight(now) + 5 * MIN
  if (!configured) return tomorrow
  if (state && state.date === localDate(now)) {
    if (state.signed || state.errorCode === "AUTH") return tomorrow
  }
  return Math.min(now + RETRY_AFTER, tomorrow)
}

export function rewardText(state: Pick<DayState, "nextRewardDays" | "nextRewardStars">): string {
  if (state.nextRewardDays <= 0) return "—"
  const stars = state.nextRewardStars > 0 ? `（+${state.nextRewardStars} 星）` : ""
  return `${state.nextRewardDays} 天後${stars}`
}

/** 捷徑回傳與通知用的文字；startedAt 是這次執行開始的時間，用來判斷是不是這次才簽到 */
export function summaryOf(state: DayState | null, configured: boolean, startedAt: number = 0): string {
  if (!configured) return "MOZE Check 尚未設定憑證，請開啟腳本貼上請求標頭"
  if (!state || state.date !== localDate()) return "MOZE 尚未簽到"
  if (!state.signed) return `MOZE 簽到失敗：${state.error || "未知錯誤"}`
  const fresh = !!state.signedAt && state.signedAt >= startedAt && startedAt > 0
  const parts = [`${fresh ? "MOZE 簽到成功" : "MOZE 今天已簽到"}：連續 ${state.streak} 天`]
  if (fresh && state.granted > 0) parts.push(`獲得 ${state.granted} 顆星`)
  if (state.nextRewardDays > 0) parts.push(`下次獎勵 ${rewardText(state)}`)
  if (state.pending > 0) parts.push(`有 ${state.pending} 項獎勵待領`)
  return parts.join("，")
}
