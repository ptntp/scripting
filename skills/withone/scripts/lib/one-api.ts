/**
 * one-api.ts — One（withone.ai）REST API 的核心邏輯，不依賴 Scripting 模組，方便在 Node 測試。
 * 由 ../one.ts（Scripting 入口）呼叫；API Key 由呼叫端傳入，本檔不讀寫 Keychain。
 */

const BASE = "https://api.withone.ai"
const REQUEST_TIMEOUT_SECONDS = 60
/** find 每份文件預設附上的字數，以及一次回答的文件總量上限。 */
const DOC_DEFAULT_CHARS = 8000
const DOC_BUDGET_CHARS = 40000
/** execute 回應內容的字數上限，超過就截斷。 */
const RESPONSE_MAX_CHARS = 60000
const FIND_MAX_REQUESTS = 10

type AnyRecord = Record<string, any>

export interface Params {
  command?: string
  requests?: unknown
  task?: string
  action_id?: string
  action_ids?: unknown
  offset?: unknown
  max_chars?: unknown
  connection_key?: string
  data?: unknown
  path_variables?: unknown
  query_params?: unknown
  headers?: unknown
  form_url_encoded?: unknown
  confirm?: unknown
}

export class OneError extends Error {
  type: string
  status?: number
  details?: unknown
  constructor(message: string, type = "api", status?: number, details?: unknown) {
    super(message)
    this.type = type
    this.status = status
    this.details = details
  }
}

// ───────────── 參數處理 ─────────────

/** 參數可能是物件，也可能是 JSON 字串；兩種都接受。 */
function parseJsonish(value: unknown, name: string): any {
  if (value === undefined || value === null) return undefined
  if (typeof value === "string") {
    const t = value.trim()
    if (t === "") return undefined
    if (t.startsWith("{") || t.startsWith("[")) {
      try {
        return JSON.parse(t)
      } catch {
        throw new OneError(`${name} 不是合法的 JSON。`, "validation")
      }
    }
  }
  return value
}

function toBool(value: unknown): boolean {
  return value === true || value === "true" || value === 1 || value === "1"
}

function toInt(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === "number" ? value : parseInt(String(value ?? ""), 10)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, Math.floor(n)))
}

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message
  return String(error)
}

function buildQuery(params?: AnyRecord): string {
  if (!params) return ""
  const parts: string[] = []
  for (const [key, raw] of Object.entries(params)) {
    if (raw === undefined || raw === null) continue
    const values = Array.isArray(raw) ? raw : [raw]
    for (const v of values) {
      const s = typeof v === "object" ? JSON.stringify(v) : String(v)
      parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(s)}`)
    }
  }
  return parts.join("&")
}

function parseBody(text: string): any {
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

/** 錯誤內容只留前 500 字，避免把整頁 HTML 丟回對話。 */
function summarize(data: unknown): unknown {
  if (data == null) return undefined
  const s = typeof data === "string" ? data : JSON.stringify(data)
  return s.length > 500 ? s.slice(0, 500) + "…" : data
}

function oneMessage(data: any): string {
  if (data && typeof data === "object") {
    const m = data.message ?? data.error?.message ?? data.error ?? data.description
    if (typeof m === "string") return m
  }
  if (typeof data === "string" && data.length < 300) return data
  return ""
}

function statusError(status: number, data: unknown): OneError {
  const detail = oneMessage(data)
  const suffix = detail ? `（One：${detail}）` : ""
  if (status === 401) {
    return new OneError(`API Key 無效、已刪除或未帶上（401）${suffix}。請執行 setup 重新設定。`, "auth", status)
  }
  if (status === 403) {
    return new OneError(
      `One 拒絕了這次呼叫（403）：這把 key 對該連線沒有足夠權限，或連線屬於其他空間／環境${suffix}。可到 One 後台 API keys → Configure access 調整。`,
      "forbidden",
      status,
      summarize(data),
    )
  }
  if (status === 429) {
    return new OneError(`One 回報用量已達上限或請求太頻繁（429）${suffix}。`, "rate_limit", status)
  }
  return new OneError(`One 回應 HTTP ${status}${suffix}`, "api", status, summarize(data))
}

// ───────────── One API ─────────────

async function oneRequest(
  secret: string,
  method: string,
  path: string,
  options: { query?: AnyRecord; body?: unknown } = {},
): Promise<any> {
  const qs = buildQuery(options.query)
  const url = `${BASE}${path}${qs ? `?${qs}` : ""}`
  let response: any
  try {
    response = await fetch(url, {
      method,
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "x-one-secret": secret,
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      timeout: REQUEST_TIMEOUT_SECONDS,
    } as any)
  } catch (error) {
    throw new OneError(`連不到 One：${errorText(error)}`, "network")
  }
  const data = parseBody(await response.text())
  if (!response.ok) throw statusError(response.status, data)
  return data
}

/** 這把 key 的存取規則；null 表示沒有限制（所有連線皆為 Full access）。 */
export async function getOwnAccess(secret: string): Promise<AnyRecord | null> {
  const data = await oneRequest(secret, "GET", "/v1/access/me")
  if (data === null || data === undefined || data === "") return null
  if (typeof data !== "object") return null
  return { methods: data.methods ?? null, rules: data.rules ?? null }
}

function levelFromMethods(methods: string[] | null | undefined): string {
  if (!methods) return "full"
  const set = new Set(methods.map(m => m.toUpperCase()))
  if (set.has("DELETE")) return "full"
  if (set.has("POST") || set.has("PUT") || set.has("PATCH")) return "read_write"
  if (set.has("GET")) return "read_only"
  return "none"
}

/** 依 /v1/access/me 的規則算出這把 key 在某條連線上的權限；null 表示碰不到。 */
function accessFor(doc: AnyRecord | null, conn: AnyRecord): AnyRecord | null {
  if (!doc) return { level: "full" }
  if (doc.rules === null || doc.rules === undefined) return { level: levelFromMethods(doc.methods) }
  const rule = (doc.rules as AnyRecord[]).find(r =>
    (r.type === "connection" && r.connectionKey === conn.key) ||
    (r.type === "connectionDefinition" && r.connectionDefinitionId === conn.connector),
  )
  if (!rule) return null
  if (Array.isArray(rule.actionIds)) return { level: "custom", actionIds: rule.actionIds }
  return { level: levelFromMethods(rule.methods ?? doc.methods) }
}

export async function listConnections(secret: string) {
  const rows: AnyRecord[] = []
  let page = 1
  let total = Infinity
  while (rows.length < total && page <= 20) {
    const data = await oneRequest(secret, "GET", "/v1/vault/connections", { query: { page, limit: 100 } })
    const batch: AnyRecord[] = Array.isArray(data?.rows) ? data.rows : []
    rows.push(...batch)
    total = typeof data?.total === "number" ? data.total : rows.length
    if (batch.length === 0) break
    page++
  }

  let access: AnyRecord | null = null
  let accessNote: string | undefined
  try {
    access = await getOwnAccess(secret)
  } catch {
    accessNote = "讀不到這把 key 的權限設定，以下 access 僅供參考，實際以 One 後台為準。"
  }

  let hidden = 0
  const connections = rows
    .filter(r => r && r.active !== false)
    .flatMap(r => {
      const a = accessNote ? { level: "unknown" } : accessFor(access, r)
      if (!a) {
        hidden++
        return []
      }
      const item: AnyRecord = { platform: r.platform, key: r.key, tags: r.tags ?? [], access: a }
      for (const field of ["name", "label", "identity", "identityType", "environment"]) {
        if (typeof r[field] === "string" && r[field]) item[field] = r[field]
      }
      return [item]
    })

  return {
    ok: true,
    connectedCount: connections.length,
    connections,
    ...(hidden > 0 ? { hiddenCount: hidden, hiddenNote: "有連線不在這把 key 的權限範圍內（No access），已略過。" } : {}),
    ...(accessNote ? { accessNote } : {}),
    next: "用 find 指令找動作：platform 用上面的 platform 值，intent 用幾個字描述操作。",
  }
}

// ── 動作文件 ──

const actionCache = new Map<string, AnyRecord>()

async function getAction(secret: string, actionId: string): Promise<AnyRecord> {
  const id = actionId.trim()
  if (!id) throw new OneError("缺少 action_id。請用 find 回傳的 actionId。", "validation")
  const cached = actionCache.get(id)
  if (cached) return cached
  const data = await oneRequest(secret, "GET", "/v1/knowledge", { query: { _id: id } })
  const row = Array.isArray(data?.rows) ? data.rows[0] : undefined
  if (!row) throw new OneError(`找不到動作 ${id}。請用 find 回傳的 actionId。`, "not_found")
  actionCache.set(id, row)
  return row
}

function heading(a: AnyRecord, id: string): string {
  const method = String(a.method ?? "?").toUpperCase()
  const access = a.access ? ` · access: ${a.access}` : ""
  return `${a.title ?? "(untitled)"} · \`${method} ${a.path ?? ""}\` · actionId: \`${id}\`${access}`
}

function sliceDoc(knowledge: unknown, id: string, offset: number, maxChars: number): string {
  if (typeof knowledge !== "string" || !knowledge.trim()) return "（這個動作沒有附加文件。）"
  const total = knowledge.length
  const start = Math.min(offset, total)
  const end = Math.min(total, start + maxChars)
  let text = knowledge.slice(start, end)
  if (start > 0) text = `（從第 ${start} 字開始）\n` + text
  if (end < total) {
    text += `\n\n（文件已截斷：共 ${total} 字，顯示到第 ${end} 字。需要更多時用 docs 指令：action_id "${id}"、offset ${end}。）`
  }
  return text
}

export async function findActions(secret: string, p: Params) {
  const requests = parseJsonish(p.requests, "requests")
  if (!Array.isArray(requests) || requests.length === 0 || requests.length > FIND_MAX_REQUESTS) {
    throw new OneError(`requests 需要 1 到 ${FIND_MAX_REQUESTS} 筆 { platform, intent }。`, "validation")
  }
  const cleaned = requests.map((r: AnyRecord, i: number) => {
    const platform = String(r?.platform ?? "").trim()
    const intent = String(r?.intent ?? "").trim()
    if (!platform || !intent) throw new OneError(`requests[${i}] 缺少 platform 或 intent。`, "validation")
    return { platform, intent }
  })
  const task = typeof p.task === "string" && p.task.trim() ? p.task.trim() : undefined
  const perDoc = toInt(p.max_chars, DOC_DEFAULT_CHARS, 500, DOC_BUDGET_CHARS)

  const answers = await oneRequest(secret, "POST", "/v1/available-actions/find", {
    body: { requests: cleaned, ...(task ? { task } : {}), knowledgeAgent: false },
  })
  if (!Array.isArray(answers)) throw new OneError("One 的 find 回應格式不如預期。", "parse", undefined, summarize(answers))

  let budget = DOC_BUDGET_CHARS
  const sections: string[] = []

  for (let i = 0; i < cleaned.length; i++) {
    const intent = cleaned[i]
    const a: AnyRecord = answers[i] ?? {}
    const selected: AnyRecord[] = Array.isArray(a.selected) ? a.selected : []
    const also: AnyRecord[] = Array.isArray(a.alsoSelected) ? a.alsoSelected : []
    const alternatives: AnyRecord[] = Array.isArray(a.alternatives) ? a.alternatives : []
    const parts: string[] = [`## ${intent.platform}: ${intent.intent}`]

    if (a.selector === "unknown_platform") {
      const s: string[] = Array.isArray(a.suggestions) ? a.suggestions : []
      parts.push(`One 沒有叫 \`${intent.platform}\` 的平台。${s.length ? `是不是 ${s.map(x => `\`${x}\``).join("、")}？` : "請用 list 回傳的 platform 值。"}`)
    } else if (a.selector === "none_fit" || selected.length === 0) {
      parts.push(alternatives.length ? "沒有完全符合的動作，換個說法，或用 docs 讀下面的候選。" : "找不到符合的動作，請換個說法或確認 platform。")
    } else if (a.selector === "search_order") {
      parts.push("One 的判斷模型暫時無法使用，以下是搜尋排名第一的結果，使用前先確認是否合用。")
    } else if (typeof a.confidence === "number") {
      parts.push(`選擇信心 ${a.confidence.toFixed(2)}。`)
    }

    for (const action of selected) {
      const id = String(action.systemId ?? action._id ?? "")
      let body = "（文件省略以控制長度，需要時用 docs 讀取。）"
      if (budget > 0 && id) {
        try {
          const details = await getAction(secret, id)
          body = sliceDoc(details.knowledge, id, 0, Math.min(perDoc, budget))
          budget -= body.length
        } catch (error) {
          body = `（讀不到文件：${errorText(error)}）`
        }
      }
      parts.push(`### ${heading(action, id)}\n\n${body}`)
    }

    const listing = (lead: string, list: AnyRecord[]) => {
      if (list.length === 0) return
      parts.push(`${lead}：\n` + list.map(x => `- ${heading(x, String(x.systemId ?? x._id ?? ""))}`).join("\n"))
    }
    listing("同樣需要的動作（未附文件，用 docs 讀）", also)
    if (a.runnerUp) listing("若主選不合用，改用這個（二擇一，不要兩個都用）", [a.runnerUp])
    listing("其他候選（未附文件）", alternatives)
    sections.push(parts.join("\n\n"))
  }

  const text =
    sections.join("\n\n---\n\n") +
    "\n\n---\n\n用 execute 執行：action_id、connection_key（list 取得），以及文件要求的 data、path_variables、query_params。access 不是 read 的動作，要先向使用者說明並取得同意，再帶 confirm: true。"
  return { ok: true, text }
}

export async function readDocs(secret: string, p: Params) {
  const idsRaw = parseJsonish(p.action_ids, "action_ids")
  const ids: string[] = Array.isArray(idsRaw)
    ? idsRaw.map(x => String(x))
    : p.action_id
      ? [String(p.action_id)]
      : []
  if (ids.length === 0 || ids.length > 10) throw new OneError("docs 需要 action_id，或 1 到 10 個 action_ids。", "validation")
  const offset = toInt(p.offset, 0, 0, Number.MAX_SAFE_INTEGER)
  const maxChars = toInt(p.max_chars, 20000, 500, 60000)
  const docs: string[] = []
  for (const id of ids) {
    try {
      const a = await getAction(secret, id)
      docs.push(`### ${heading(a, id)}\n\n${sliceDoc(a.knowledge, id, offset, maxChars)}`)
    } catch (error) {
      docs.push(`### ${id}\n\n（${errorText(error)}）`)
    }
  }
  return { ok: true, text: docs.join("\n\n---\n\n") }
}

// ── 執行動作 ──

const RESERVED_PREFIX = "x-one-"
const TRANSPORT_HEADERS = new Set(["host", "connection", "content-length", "transfer-encoding", "keep-alive", "proxy-connection", "te", "trailer", "upgrade"])
const METHOD_OVERRIDE = new Set(["x-http-method-override", "x-http-method", "x-method-override"])

function foldName(name: string): string {
  return name.toLowerCase().replace(/[\s_-]/g, "")
}

/** 把 {var} 或 {{var}} 換成值；名稱比對會忽略大小寫、底線、連字號。 */
function fillPath(path: string, variables: AnyRecord): string {
  const expected = [...path.matchAll(/\{\{([^}]+)\}\}|\{([^{}]+)\}/g)].map(m => (m[1] ?? m[2]).trim())
  const folded = new Map<string, unknown>()
  for (const [k, v] of Object.entries(variables)) if (!folded.has(foldName(k))) folded.set(foldName(k), v)
  const lookup = (raw: string) => {
    const name = raw.trim()
    const value = name in variables ? variables[name] : folded.get(foldName(name))
    if (value === undefined || value === null || value === "") {
      throw new OneError(`缺少路徑變數 ${name}。這個動作的路徑是 ${path}，請在 path_variables 提供：${[...new Set(expected)].join("、")}。`, "validation")
    }
    return encodeURIComponent(String(value))
  }
  const filled = path
    .replace(/\{\{([^}]+)\}\}/g, (_m, v) => lookup(v))
    .replace(/\{([^}]+)\}/g, (_m, v) => lookup(v))
  const route = filled.split(/[?#]/, 1)[0]
  if (route.split("/").some(seg => seg === "." || seg === "..")) {
    throw new OneError("path_variables 不能產生 . 或 .. 路徑。", "validation")
  }
  return filled
}

function truncateResponse(data: unknown): { responseData: unknown; truncated?: string } {
  const s = typeof data === "string" ? data : JSON.stringify(data)
  if (s === undefined || s.length <= RESPONSE_MAX_CHARS) return { responseData: data }
  return {
    responseData: s.slice(0, RESPONSE_MAX_CHARS),
    truncated: `回應共 ${s.length} 字，只保留前 ${RESPONSE_MAX_CHARS} 字。請改用分頁、篩選或較小的 limit 重新查詢。`,
  }
}

export async function executeAction(secret: string, p: Params) {
  const actionId = String(p.action_id ?? "").trim()
  const connectionKey = String(p.connection_key ?? "").trim()
  if (!actionId || !connectionKey) throw new OneError("execute 需要 action_id 和 connection_key。", "validation")

  const action = await getAction(secret, actionId)
  const method = String(action.method ?? "GET").toUpperCase()
  const access = typeof action.access === "string" ? action.access : undefined

  // 讀取以外的動作（寫入、刪除、或未分類）一律要使用者先同意。
  if (access !== "read" && !toBool(p.confirm)) {
    return {
      ok: false,
      error: {
        type: "confirmation_required",
        message: `這個動作會${access === "delete" ? "刪除" : "寫入或變更"}資料（${method} ${action.title ?? actionId}，access: ${access ?? "未分類"}）。請先向使用者說明要做什麼、對哪個帳號，取得同意後再加上 confirm: true 重新執行。`,
      },
    }
  }

  const userHeaders = (parseJsonish(p.headers, "headers") ?? {}) as AnyRecord
  const headers: Record<string, string> = {}
  for (const [name, value] of Object.entries(userHeaders)) {
    const n = name.trim().toLowerCase()
    if (n.startsWith(RESERVED_PREFIX) || TRANSPORT_HEADERS.has(n)) continue
    if (METHOD_OVERRIDE.has(n) && String(value).trim().toUpperCase() !== method) {
      throw new OneError(`標頭 ${name} 要求 ${value}，但這個動作是 ${method}。請移除該標頭。`, "validation")
    }
    headers[name] = String(value)
  }

  const formEncoded = toBool(p.form_url_encoded)
  const hasContentType = Object.keys(headers).some(h => h.toLowerCase() === "content-type")
  if (!hasContentType) headers["Content-Type"] = formEncoded ? "application/x-www-form-urlencoded" : "application/json"

  const pathVariables = (parseJsonish(p.path_variables, "path_variables") ?? {}) as AnyRecord
  const filled = fillPath(String(action.path ?? ""), pathVariables)
  const normalized = filled.startsWith("/") ? filled : `/${filled}`
  const queryParams = parseJsonish(p.query_params, "query_params") as AnyRecord | undefined
  const qs = buildQuery(queryParams)
  let url = `${BASE}/v1/passthrough${normalized}`
  if (qs) url += (url.includes("?") ? "&" : "?") + qs

  let data = parseJsonish(p.data, "data")
  if (Array.isArray(action.tags) && action.tags.includes("custom") && method !== "GET") {
    data = { ...(data && typeof data === "object" ? data : {}), connectionKey }
  }

  let body: string | undefined
  if (method !== "GET" && data !== undefined) {
    if (formEncoded && data && typeof data === "object" && !Array.isArray(data)) {
      body = Object.entries(data as AnyRecord)
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(typeof v === "object" ? JSON.stringify(v) : String(v))}`)
        .join("&")
    } else {
      body = typeof data === "string" ? data : JSON.stringify(data)
    }
  }

  let response: any
  try {
    response = await fetch(url, {
      method,
      headers: {
        ...headers,
        "x-one-secret": secret,
        "x-one-connection-key": connectionKey,
        "x-one-action-id": String(action._id ?? actionId),
      },
      body,
      timeout: REQUEST_TIMEOUT_SECONDS,
    } as any)
  } catch (error) {
    throw new OneError(
      `連不到 One：${errorText(error)}。若這個動作會變更資料，重試前先確認它是否已經生效。`,
      "network",
    )
  }

  const status: number = response.status
  const responseData = parseBody(await response.text())

  // One 會把 app 的回應標頭改名為 x-passthrough-*；沒有這類標頭的 4xx/5xx 表示是 One 自己拒絕。
  let fromPlatform = false
  try {
    response.headers.forEach((_v: string, name: string) => {
      if (name.toLowerCase().startsWith("x-passthrough-")) fromPlatform = true
    })
  } catch {
    fromPlatform = true
  }
  if (status >= 400 && !fromPlatform) throw statusError(status, responseData)

  const result = truncateResponse(responseData)
  return {
    ok: status < 400,
    status,
    ...result,
    request: { method, url, ...(body !== undefined ? { sentBody: true } : {}) },
    ...(status >= 400 ? { note: "這是 app 本身回的錯誤，原因在 responseData。" } : {}),
  }
}

// ───────────── 金鑰驗證與說明 ─────────────

export function keyEnvironment(secret: string): string {
  if (secret.startsWith("sk_live_")) return "production"
  if (secret.startsWith("sk_test_")) return "sandbox"
  return "unknown"
}

export async function verifyKey(secret: string) {
  const access = await getOwnAccess(secret)
  return {
    environment: keyEnvironment(secret),
    scope: access === null ? "這把 key 沒有限制：可用空間內所有連線（Full access）。" : "這把 key 有個別權限設定，用 list 查看各連線的 access。",
  }
}

export const HELP = {
  commands: {
    setup: "顯示設定畫面讓使用者輸入 API Key（存進 Keychain），並驗證。",
    status: "檢查是否已設定、key 是否有效（不會顯示金鑰）。",
    reset: "刪除已儲存的 API Key。",
    list: "列出 One 上已連結的 app（platform、connection key、這把 key 的權限）。",
    find: "requests: [{platform, intent}]（1–10 筆），task 選填；回傳每個操作要用的動作與文件。",
    docs: "action_id 或 action_ids，offset、max_chars 選填；讀動作文件（接續被截斷的部分）。",
    execute: "action_id、connection_key，data / path_variables / query_params / headers / form_url_encoded 選填；非 read 動作需 confirm: true。",
  },
}

/** 把例外轉成給 Agent 的錯誤物件。 */
export function errorPayload(error: unknown) {
  return error instanceof OneError
    ? { type: error.type, message: error.message, ...(error.status ? { status: error.status } : {}), ...(error.details !== undefined ? { details: error.details } : {}) }
    : { type: "unknown", message: errorText(error) }
}
