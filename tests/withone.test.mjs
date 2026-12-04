// One 技能（skills/withone）核心回歸測試（不需安裝套件）
// 執行：在 repo 根目錄 `node --test tests/*.mjs`（需 Node 22.18+，原生支援 import .ts）
// 這個資料夾不在 skills/withone/ 內，匯入技能時不會被帶到 iPhone。
import { test, beforeEach, afterEach } from "node:test"
import assert from "node:assert/strict"

const one = await import("../skills/withone/scripts/lib/one-api.ts")

const SECRET = "sk_live_TESTKEY"
let calls
let routes
let realFetch

const reply = (status, body, headers = {}) => ({
  status,
  ok: status < 400,
  text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
  headers: { forEach: cb => Object.entries(headers).forEach(([k, v]) => cb(v, k)) },
})

const route = (match, handler) => routes.push([match, handler])

beforeEach(() => {
  calls = []
  routes = []
  realFetch = globalThis.fetch
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url, method: init.method ?? "GET", headers: init.headers ?? {}, body: init.body })
    for (const [match, handler] of routes) {
      if (typeof match === "string" ? url.includes(match) : match.test(url)) return handler(url, init)
    }
    throw new Error(`沒有設定的網址：${url}`)
  }
})

afterEach(() => {
  globalThis.fetch = realFetch
})

const knowledge = rows => (url) => {
  const id = new URL(url).searchParams.get("_id")
  return reply(200, { rows: rows[id] ? [{ _id: id, ...rows[id] }] : [] })
}

test("list：只列出啟用中的連線，key 沒有限制時標為 full", async () => {
  route("/v1/vault/connections", () => reply(200, {
    rows: [
      { platform: "gmail", key: "live::gmail::default::a", tags: [], active: true, name: "me@example.com" },
      { platform: "slack", key: "live::slack::default::b", active: false },
    ],
    total: 2,
  }))
  route("/v1/access/me", () => reply(200, "null"))
  const r = await one.listConnections(SECRET)
  assert.equal(r.connectedCount, 1)
  assert.deepEqual(r.connections[0], { platform: "gmail", key: "live::gmail::default::a", tags: [], access: { level: "full" }, name: "me@example.com" })
  assert.equal(calls[0].headers["x-one-secret"], SECRET)
})

test("list：key 有個別規則時換算權限，沒有規則的連線略過", async () => {
  route("/v1/vault/connections", () => reply(200, {
    rows: [
      { platform: "notion", key: "n1", active: true },
      { platform: "hubspot", key: "h1", active: true },
      { platform: "github", key: "g1", active: true },
    ],
    total: 3,
  }))
  route("/v1/access/me", () => reply(200, {
    methods: null,
    rules: [
      { type: "connection", connectionKey: "n1", methods: ["GET"] },
      { type: "connection", connectionKey: "h1", actionIds: ["conn_mod_def::x"] },
    ],
  }))
  const r = await one.listConnections(SECRET)
  assert.deepEqual(r.connections.map(c => [c.key, c.access.level]), [["n1", "read_only"], ["h1", "custom"]])
  assert.equal(r.hiddenCount, 1)
})

test("find：附上主選文件並截斷，列出候選與未知平台建議", async () => {
  route("/v1/available-actions/find", (_url, init) => {
    const body = JSON.parse(init.body)
    assert.equal(body.requests.length, 2)
    assert.equal(body.knowledgeAgent, false)
    return reply(200, [
      { confidence: 0.9, selected: [{ systemId: "conn_mod_def::send", title: "Send Email", method: "POST", path: "/send", access: "write" }], alternatives: [{ systemId: "conn_mod_def::draft", title: "Create Draft", method: "POST", path: "/drafts" }] },
      { selector: "unknown_platform", suggestions: ["click-up"], selected: [], alternatives: [] },
    ])
  })
  route("/v1/knowledge", knowledge({ "conn_mod_def::send": { title: "Send Email", method: "POST", path: "/send", access: "write", knowledge: "x".repeat(5000) } }))
  const r = await one.findActions(SECRET, {
    requests: [{ platform: "gmail", intent: "send an email" }, { platform: "clickup", intent: "create task" }],
    max_chars: 1000,
  })
  assert.match(r.text, /actionId: `conn_mod_def::send` · access: write/)
  assert.match(r.text, /共 5000 字，顯示到第 1000 字/)
  assert.match(r.text, /Create Draft/)
  assert.match(r.text, /`click-up`/)
})

test("find：requests 可以是 JSON 字串，缺欄位時回 validation", async () => {
  await assert.rejects(one.findActions(SECRET, { requests: '[{"platform":"gmail"}]' }), e => e.type === "validation")
  await assert.rejects(one.findActions(SECRET, { requests: [] }), e => e.type === "validation")
})

test("execute：非 read 動作沒有 confirm 時不送出", async () => {
  route("/v1/knowledge", knowledge({ "conn_mod_def::send": { method: "POST", path: "/send", access: "write" } }))
  const r = await one.executeAction(SECRET, { action_id: "conn_mod_def::send", connection_key: "k", data: { a: 1 } })
  assert.equal(r.ok, false)
  assert.equal(r.error.type, "confirmation_required")
  assert.ok(!calls.some(c => c.url.includes("/v1/passthrough")))
})

test("execute：填入路徑變數與查詢參數、過濾 x-one-* 標頭、帶上 One 標頭", async () => {
  route("/v1/knowledge", knowledge({ "conn_mod_def::list": { method: "GET", path: "/users/{{userId}}/messages", access: "read" } }))
  route("/v1/passthrough/", () => reply(200, { messages: [{ id: "1" }] }, { "x-passthrough-content-type": "application/json" }))
  const r = await one.executeAction(SECRET, {
    action_id: "conn_mod_def::list",
    connection_key: "live::gmail::default::a",
    path_variables: { user_id: "me" },
    query_params: { maxResults: 5 },
    headers: { "x-one-secret": "evil", "X-Extra": "1" },
  })
  assert.equal(r.ok, true)
  assert.deepEqual(r.responseData, { messages: [{ id: "1" }] })
  const sent = calls.at(-1)
  assert.equal(sent.url, "https://api.withone.ai/v1/passthrough/users/me/messages?maxResults=5")
  assert.equal(sent.headers["x-one-secret"], SECRET)
  assert.equal(sent.headers["x-one-connection-key"], "live::gmail::default::a")
  assert.equal(sent.headers["x-one-action-id"], "conn_mod_def::list")
  assert.equal(sent.headers["X-Extra"], "1")
  assert.equal(sent.body, undefined)
  assert.ok(!JSON.stringify(r).includes(SECRET))
})

test("execute：寫入動作帶 confirm 後送出 JSON；custom 動作補上 connectionKey", async () => {
  route("/v1/knowledge", knowledge({ "conn_mod_def::custom": { method: "POST", path: "/c", access: "write", tags: ["custom"] } }))
  route("/v1/passthrough/c", () => reply(201, { done: true }, { "x-passthrough-x": "1" }))
  const r = await one.executeAction(SECRET, { action_id: "conn_mod_def::custom", connection_key: "ck", data: '{"title":"hi"}', confirm: true })
  assert.equal(r.status, 201)
  assert.deepEqual(JSON.parse(calls.at(-1).body), { title: "hi", connectionKey: "ck" })
})

test("execute：缺路徑變數、路徑變數含 .. 時回 validation", async () => {
  route("/v1/knowledge", knowledge({ "conn_mod_def::get": { method: "GET", path: "/items/{id}", access: "read" } }))
  await assert.rejects(one.executeAction(SECRET, { action_id: "conn_mod_def::get", connection_key: "k" }), e => e.type === "validation" && /id/.test(e.message))
  await assert.rejects(one.executeAction(SECRET, { action_id: "conn_mod_def::get", connection_key: "k", path_variables: { id: ".." } }), e => e.type === "validation")
})

test("execute：One 拒絕（沒有 x-passthrough- 標頭）與 app 自己的錯誤分開處理", async () => {
  route("/v1/knowledge", knowledge({ "conn_mod_def::r": { method: "GET", path: "/r", access: "read" } }))
  route("/v1/passthrough/r", () => reply(403, "403 Forbidden"))
  await assert.rejects(one.executeAction(SECRET, { action_id: "conn_mod_def::r", connection_key: "k" }), e => e.type === "forbidden" && e.status === 403)

  routes = []
  route("/v1/knowledge", knowledge({ "conn_mod_def::r": { method: "GET", path: "/r", access: "read" } }))
  route("/v1/passthrough/r", () => reply(404, { error: "not found" }, { "x-passthrough-content-type": "application/json" }))
  const r = await one.executeAction(SECRET, { action_id: "conn_mod_def::r", connection_key: "k" })
  assert.equal(r.ok, false)
  assert.equal(r.status, 404)
  assert.deepEqual(r.responseData, { error: "not found" })
})

test("401 轉成 auth 錯誤；verifyKey 判斷環境", async () => {
  route("/v1/access/me", () => reply(401, { message: "Unauthorized" }))
  await assert.rejects(one.verifyKey(SECRET), e => e.type === "auth")

  routes = []
  route("/v1/access/me", () => reply(200, "null"))
  const info = await one.verifyKey("sk_test_abc")
  assert.equal(info.environment, "sandbox")
  assert.deepEqual(one.errorPayload(new Error("boom")), { type: "unknown", message: "boom" })
})
