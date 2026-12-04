/**
 * one.ts — 讓 Scripting Agent 透過 One（withone.ai）的 REST API 操作已連結的 app。
 *
 * One 的遠端 MCP 只接受 OAuth，而 Scripting 的 MCP 設定沒有 OAuth，
 * 所以這裡改用 API Key（x-one-secret）呼叫 One 的 REST API，流程與 One MCP 相同：
 * list（列出連線）→ find（找動作與文件）→ execute（執行）。
 *
 * 用法：
 *   scripting-ts run "<skill_dir>/scripts/one.ts" --queryparameters '<JSON>' --timeout 90
 */

import { Script } from "scripting"
import { promptForKey, getStoredKey, clearStoredKey } from "./setup-page"
import {
  OneError,
  HELP,
  errorPayload,
  executeAction,
  findActions,
  listConnections,
  readDocs,
  verifyKey,
} from "./lib/one-api"
import type { Params } from "./lib/one-api"

async function setup() {
  const saved = await promptForKey()
  if (!saved) return { ok: false, error: { type: "cancelled", message: "使用者取消了設定。" } }
  const secret = getStoredKey()
  if (!secret) return { ok: false, error: { type: "not_configured", message: "API Key 沒有存成功，請再執行一次 setup。" } }
  try {
    const info = await verifyKey(secret)
    return { ok: true, configured: true, ...info }
  } catch (error) {
    if (error instanceof OneError && error.type === "auth") {
      clearStoredKey()
      return { ok: false, error: { type: "auth", message: "One 不接受這把 API Key（401），已清除。請確認金鑰後再執行 setup。" } }
    }
    throw error
  }
}

async function requireKey(): Promise<string> {
  const existing = getStoredKey()
  if (existing) return existing
  const result = await setup()
  const secret = getStoredKey()
  if (!result.ok || !secret) {
    throw new OneError("尚未設定 One API Key。請執行 setup，讓使用者在設定畫面貼上金鑰（不要在對話中索取金鑰）。", "not_configured")
  }
  return secret
}

async function main(): Promise<unknown> {
  const p = ((Script.queryParameters ?? {}) as unknown) as Params
  const command = String(p.command ?? "").trim().toLowerCase() || "help"

  switch (command) {
    case "help":
      return { ok: true, ...HELP }
    case "setup":
      return setup()
    case "reset":
      clearStoredKey()
      return { ok: true, message: "已刪除儲存的 One API Key。" }
    case "status": {
      const secret = getStoredKey()
      if (!secret) return { ok: true, configured: false, message: "尚未設定，請執行 setup。" }
      return { ok: true, configured: true, ...(await verifyKey(secret)) }
    }
    case "list":
      return listConnections(await requireKey())
    case "find":
      return findActions(await requireKey(), p)
    case "docs":
      return readDocs(await requireKey(), p)
    case "execute":
      return executeAction(await requireKey(), p)
    default:
      throw new OneError(`不認得的指令 ${command}。可用：${Object.keys(HELP.commands).join("、")}。`, "validation")
  }
}

main()
  .then(result => Script.exit(JSON.stringify(result)))
  .catch(error => Script.exit(JSON.stringify({ ok: false, error: errorPayload(error) })))
