// MOZE Check 核心回歸測試（不需安裝套件）
// 執行：在 repo 根目錄 `node --test tests/*.mjs`（需 Node 22.18+，原生支援 import .ts）
// 這裡的 token、uuid 都是假資料。
import { test, beforeEach, afterEach } from "node:test"
import assert from "node:assert/strict"

process.env.TZ = "Asia/Taipei"
const moze = await import("../MozeCheck/src/moze.ts")

// ── 假資料 ──

const SESSION = "0123456789abcdef".repeat(4)
const SESSION2 = "fedcba9876543210".repeat(4)
const UUID = "11111111-2222-3333-4444-555555555555"
const JWT = "eyJraWQiOiJ0ZXN0IiwiYWxnIjoiUlMyNTYifQ.eyJpc3MiOiJ0ZXN0In0.c2lnbmF0dXJl"
const UA = "MOZE-SwiftUI/4.4.5 (app.moze; build:4; iOS 27.3.0) Alamofire/5.0.0"

const RESULT = {
  date: "2026-12-17", isFirstToday: true, currentStreak: 1, longestStreak: 1, grantedStars: 0,
  grantReasons: [], daysToNextReward: 29, nextRewardStars: 0, pendingRewards: [], starBalance: 0,
}

// 台灣 2026-12-17 23:10
const NOW = Date.parse("2026-12-17T15:10:00Z")

// ── 模擬平台：Keychain、Storage、fetch ──

let keychain
let storage
let calls
let respond
let realFetch

const reply = (status, body) => ({ status, text: async () => (typeof body === "string" ? body : JSON.stringify(body)) })

beforeEach(() => {
  keychain = new Map()
  storage = new Map()
  calls = []
  respond = () => reply(200, RESULT)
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
    calls.push({ url, init })
    return respond(url, init)
  }
})

afterEach(() => {
  globalThis.fetch = realFetch
  delete globalThis.Keychain
  delete globalThis.Storage
})

const configure = () => moze.saveCredentials({ sessionToken: SESSION, uuid: UUID, identityToken: JWT })

// ── 日期 ──

test("當地日期跟著手機時區換日（台灣與美國）", () => {
  const before = Date.parse("2026-12-17T15:59:00Z") // 台灣 23:59
  const after = Date.parse("2026-12-17T16:00:00Z") // 台灣隔天 00:00
  assert.equal(moze.deviceOffset(before), 480)
  assert.equal(moze.localDate(before), "2026-12-17")
  assert.equal(moze.localDate(after), "2026-12-18")
  assert.equal(moze.nextLocalMidnight(before), after)
  // 美東 UTC-5：台灣 12/18 00:00 時美東還是 12/17 11:00
  assert.equal(moze.localDate(after, -300), "2026-12-17")
  assert.equal(moze.nextLocalMidnight(after, -300), Date.parse("2026-12-18T05:00:00Z"))
})

// ── 解析貼上的標頭 ──

test("解析 Surge 請求詳情的標頭文字", () => {
  const text = [
    "POST /api/v1/check-ins HTTP/2",
    ":authority: sync.moze.app",
    "content-type: application/json",
    `uuid: ${UUID.toLowerCase()}`,
    `identity-token: ${JWT}`,
    "accept: */*",
    `session-token: ${SESSION}`,
    `user-agent: ${UA}`,
  ].join("\r\n")
  assert.deepEqual(moze.parseHeaders(text), { sessionToken: SESSION, uuid: UUID, identityToken: JWT, userAgent: UA })
})

test("解析 cURL、HAR 與 Surge 匯出的 model.json", () => {
  const curl = `curl -X POST 'https://sync.moze.app/api/v1/check-ins' -H 'session-token: ${SESSION}' -H "uuid: ${UUID}" -H 'user-agent: ${UA}'`
  assert.deepEqual(moze.parseHeaders(curl), { sessionToken: SESSION, uuid: UUID, userAgent: UA })

  const har = JSON.stringify({ headers: [
    { name: "session-token", value: SESSION },
    { name: "uuid", value: UUID },
    { name: "identity-token", value: JWT },
  ] })
  assert.deepEqual(moze.parseHeaders(har), { sessionToken: SESSION, uuid: UUID, identityToken: JWT })

  // model.json 的 requestHeader 是一整段字串，換行被寫成 \r\n 字元
  const model = JSON.stringify({
    requestHeader: `POST /api/v1/check-ins HTTP/2\r\nuuid: ${UUID}\r\nidentity-token: ${JWT}\r\nsession-token: ${SESSION}\r\nuser-agent: ${UA}\r\n\r\n`,
    "x-request-uuid": "not-this",
  })
  assert.deepEqual(moze.parseHeaders(model), { sessionToken: SESSION, uuid: UUID, identityToken: JWT, userAgent: UA })
  // Surge 的 model.json 會把 / 寫成 \/
  assert.deepEqual(moze.parseHeaders(model.replaceAll("/", "\\/")), { sessionToken: SESSION, uuid: UUID, identityToken: JWT, userAgent: UA })
})

test("找不到或格式不對的欄位不會出現", () => {
  assert.deepEqual(moze.parseHeaders("hello"), {})
  assert.deepEqual(moze.parseHeaders("session-token: short\nuuid: 123"), {})
  // 只差在名稱前綴的標頭不能誤判
  assert.deepEqual(moze.parseHeaders(`x-request-uuid: ${UUID}`), {})
})

// ── 憑證 ──

test("儲存憑證：驗證格式、沿用原值、只顯示末 4 碼", () => {
  assert.equal(moze.hasCredentials(), false)
  assert.throws(() => moze.saveCredentials({ sessionToken: SESSION }), /缺少 uuid/)
  assert.throws(() => moze.saveCredentials({ sessionToken: "短", uuid: UUID }), /session-token 格式/)
  assert.throws(() => moze.saveCredentials({ sessionToken: SESSION, uuid: "abc" }), /uuid 格式/)
  assert.equal(keychain.size, 0, "格式錯誤時整批不儲存")

  moze.saveCredentials({ sessionToken: ` ${SESSION} `, uuid: UUID.toLowerCase() })
  let creds = moze.getCredentials()
  assert.equal(creds.sessionToken, SESSION)
  assert.equal(creds.uuid, UUID)
  assert.equal(creds.identityToken, "")
  assert.equal(creds.userAgent, moze.DEFAULT_UA)

  // 只更新 identity-token 與 UA，其他沿用
  moze.saveCredentials({ identityToken: JWT, userAgent: "MOZE-SwiftUI/9.9 test" })
  creds = moze.getCredentials()
  assert.equal(creds.sessionToken, SESSION)
  assert.equal(creds.identityToken, JWT)
  assert.equal(creds.userAgent, "MOZE-SwiftUI/9.9 test")

  const info = moze.getSavedInfo()
  assert.equal(info.session, `…${SESSION.slice(-4)}`)
  assert.equal(info.uuid, UUID)
  assert.equal(info.hasIdentity, true)

  moze.clearAll()
  assert.equal(moze.hasCredentials(), false)
})

// ── 簽到 API ──

test("簽到請求的網址、標頭與內容和 MOZE 相同", async () => {
  configure()
  const result = await moze.postCheckIn(moze.getCredentials(), NOW, 480)
  assert.equal(calls.length, 1)
  const { url, init } = calls[0]
  assert.equal(url, "https://sync.moze.app/api/v1/check-ins")
  assert.equal(init.method, "POST")
  assert.equal(init.headers["session-token"], SESSION)
  assert.equal(init.headers.uuid, UUID)
  assert.equal(init.headers["identity-token"], JWT)
  assert.equal(init.headers["Content-Type"], "application/json")
  assert.match(init.headers["User-Agent"], /^MOZE-SwiftUI\//)
  assert.deepEqual(JSON.parse(init.body), { localDate: "2026-12-17", source: "manual", utcOffsetMinutes: 480 })
  assert.equal(result.isFirstToday, true)
  assert.equal(result.daysToNextReward, 29)
  assert.equal(result.pendingRewards, 0)
})

test("沒有 identity-token 時不送這個標頭；出國時送當地日期與時差", async () => {
  moze.saveCredentials({ sessionToken: SESSION, uuid: UUID })
  await moze.postCheckIn(moze.getCredentials(), Date.parse("2026-12-18T03:00:00Z"), -300)
  const { init } = calls[0]
  assert.equal("identity-token" in init.headers, false)
  assert.deepEqual(JSON.parse(init.body), { localDate: "2026-12-17", source: "manual", utcOffsetMinutes: -300 })
})

test("錯誤分類：401／403 是憑證失效，其他顯示伺服器訊息，連不上是網路錯誤", async () => {
  configure()
  const creds = moze.getCredentials()
  respond = () => reply(401, { error: "Unauthorized" })
  await assert.rejects(moze.postCheckIn(creds, NOW), (e) => e.code === "AUTH")
  respond = () => reply(403, "")
  await assert.rejects(moze.postCheckIn(creds, NOW), (e) => e.code === "AUTH")
  respond = () => reply(422, { errors: [{ message: "localDate is invalid" }] })
  await assert.rejects(moze.postCheckIn(creds, NOW), (e) => e.code === "API" && /localDate is invalid/.test(e.message))
  respond = () => reply(500, "<html>")
  await assert.rejects(moze.postCheckIn(creds, NOW), (e) => e.code === "API" && /HTTP 500/.test(e.message))
  respond = () => reply(200, { ok: true })
  await assert.rejects(moze.postCheckIn(creds, NOW), (e) => e.code === "API")
  respond = () => { throw new TypeError("offline") }
  await assert.rejects(moze.postCheckIn(creds, NOW), (e) => e.code === "NETWORK")
})

// ── 狀態與自動簽到 ──

test("簽到寫入今日狀態；重複送出保留第一次獲得的星星", async () => {
  configure()
  respond = () => reply(200, { ...RESULT, currentStreak: 30, longestStreak: 30, grantedStars: 5, grantReasons: ["streak_30"], starBalance: 12, daysToNextReward: 30, nextRewardStars: 5 })
  let state = await moze.runCheckIn(NOW)
  assert.equal(state.date, "2026-12-17")
  assert.equal(state.signed, true)
  assert.equal(state.streak, 30)
  assert.equal(state.granted, 5)
  assert.deepEqual(state.grantReasons, ["streak_30"])
  assert.equal(state.signedAt, NOW)
  assert.equal(moze.rewardText(state), "30 天後（+5 星）")

  respond = () => reply(200, { ...RESULT, isFirstToday: false, currentStreak: 30, longestStreak: 30, grantedStars: 0, starBalance: 12 })
  state = await moze.runCheckIn(NOW + 60_000)
  assert.equal(state.granted, 5)
  assert.equal(state.signedAt, NOW)
  assert.equal(state.checkedAt, NOW + 60_000)
})

test("自動簽到：簽過不再送、失敗 15 分鐘後重試、憑證失效等使用者處理、換日重來", async () => {
  configure()
  respond = () => reply(500, "")
  let state = await moze.autoCheckIn(NOW)
  assert.equal(state.signed, false)
  assert.equal(state.errorCode, "API")
  assert.equal(calls.length, 1)

  await moze.autoCheckIn(NOW + 14 * moze.MIN)
  assert.equal(calls.length, 1, "15 分鐘內不重試")

  respond = () => reply(200, RESULT)
  state = await moze.autoCheckIn(NOW + 15 * moze.MIN)
  assert.equal(calls.length, 2)
  assert.equal(state.signed, true)
  assert.equal(state.error, undefined)

  await moze.autoCheckIn(NOW + 30 * moze.MIN)
  assert.equal(calls.length, 2, "今天簽過就不送")

  // 隔天（台灣 12/18 00:10）
  const tomorrow = Date.parse("2026-12-17T16:10:00Z")
  respond = () => reply(401, "")
  state = await moze.autoCheckIn(tomorrow)
  assert.equal(calls.length, 3)
  assert.equal(state.date, "2026-12-18")
  assert.equal(state.errorCode, "AUTH")
  await moze.autoCheckIn(tomorrow + 60 * moze.MIN)
  assert.equal(calls.length, 3, "憑證失效時背景不重試")

  // 貼上新的 session-token 後恢復
  moze.saveCredentials({ sessionToken: SESSION2 })
  assert.equal(moze.getState().errorCode, undefined)
  respond = () => reply(200, { ...RESULT, date: "2026-12-18", currentStreak: 2 })
  state = await moze.autoCheckIn(tomorrow + 61 * moze.MIN)
  assert.equal(calls.length, 4)
  assert.equal(calls[3].init.headers["session-token"], SESSION2)
  assert.equal(state.streak, 2)
})

test("沒有憑證時不送請求", async () => {
  const state = await moze.autoCheckIn(NOW)
  assert.equal(state, null)
  assert.equal(calls.length, 0)
})

test("換日只沿用最長連續與星星餘額", () => {
  moze.patchState({ signed: true, streak: 10, longest: 20, stars: 7, granted: 3, nextRewardDays: 5 }, NOW)
  const next = moze.patchState({ checkedAt: 1 }, Date.parse("2026-12-17T16:30:00Z"))
  assert.equal(next.date, "2026-12-18")
  assert.equal(next.signed, false)
  assert.equal(next.streak, 0)
  assert.equal(next.granted, 0)
  assert.equal(next.longest, 20)
  assert.equal(next.stars, 7)
})

// ── 小工具與捷徑 ──

test("小工具狀態與下次更新時間", () => {
  const midnight = Date.parse("2026-12-17T16:00:00Z")
  assert.deepEqual(moze.widgetStateOf(null, false, NOW), { kind: "setup" })
  assert.deepEqual(moze.widgetStateOf(null, true, NOW), { kind: "unsigned" })
  assert.equal(moze.nextReload(null, true, NOW), NOW + 15 * moze.MIN)

  let state = moze.patchState({ checkedAt: NOW, error: "連線逾時", errorCode: "NETWORK" }, NOW)
  assert.deepEqual(moze.widgetStateOf(state, true, NOW), { kind: "error", message: "連線逾時" })
  // 23:50 失敗：下次更新不超過明天 00:05
  assert.equal(moze.nextReload(state, true, midnight - 10 * moze.MIN), midnight + 5 * moze.MIN)

  state = moze.patchState({ errorCode: "AUTH" }, NOW)
  assert.equal(moze.nextReload(state, true, NOW), midnight + 5 * moze.MIN)

  state = moze.patchState({ signed: true, streak: 3, error: undefined, errorCode: undefined }, NOW)
  assert.equal(moze.widgetStateOf(state, true, NOW).kind, "signed")
  assert.equal(moze.nextReload(state, true, NOW), midnight + 5 * moze.MIN)
  // 隔天舊狀態視為尚未簽到
  assert.deepEqual(moze.widgetStateOf(state, true, midnight + moze.MIN), { kind: "unsigned" })
})

test("捷徑摘要分辨這次簽到與早就簽過", async () => {
  configure()
  const realNow = Date.now()
  respond = () => reply(200, { ...RESULT, currentStreak: 4, grantedStars: 2, daysToNextReward: 26, pendingRewards: [{ id: 1 }] })
  const state = await moze.runCheckIn(realNow)
  assert.equal(moze.summaryOf(state, true, realNow), "MOZE 簽到成功：連續 4 天，獲得 2 顆星，下次獎勵 26 天後，有 1 項獎勵待領")
  assert.equal(moze.summaryOf(state, true, realNow + 1000), "MOZE 今天已簽到：連續 4 天，下次獎勵 26 天後，有 1 項獎勵待領")
  assert.match(moze.summaryOf(null, false), /尚未設定憑證/)
  const failed = moze.patchState({ signed: false, error: "憑證失效", errorCode: "AUTH" }, realNow)
  assert.equal(moze.summaryOf(failed, true, realNow), "MOZE 簽到失敗：憑證失效")
})
