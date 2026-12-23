// IPCheck 離線回歸測試（不需安裝套件）
// 執行：在 repo 根目錄 `node --test tests/*.mjs`（需 Node 22.18+，原生支援 import .ts）
// 測試內容在 IPCheck/tests/regression.ts，手機上的 Scripting 也能直接執行；這裡只提供替身，讓它在電腦與 CI 上執行。
import { test } from "node:test"
import assert from "node:assert/strict"
import { registerHooks } from "node:module"

let finish
const finished = new Promise((resolve) => { finish = resolve })
globalThis.__ipcheck = { exit: (result) => finish(result) }

// 離線測試不該連網；真的呼叫到時讓它失敗。
const scripting = `
export const Script = { exit: (result) => globalThis.__ipcheck.exit(result) }
export const Device = {}
export const AbortController = globalThis.AbortController
export const fetch = async (url) => { throw new Error("離線測試不應連網：" + url) }
`

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "scripting") {
      return { url: `data:text/javascript,${encodeURIComponent(scripting)}`, shortCircuit: true }
    }
    try {
      return next(specifier, context)
    } catch (error) {
      if (specifier.startsWith(".") && !/\.[cm]?[jt]sx?$/.test(specifier)) return next(`${specifier}.ts`, context)
      throw error
    }
  },
})

const storage = new Map()
globalThis.Storage = {
  get: (k) => (storage.has(k) ? storage.get(k) : null),
  set: (k, v) => { storage.set(k, v); return true },
  remove: (k) => { storage.delete(k) },
}
globalThis.Keychain = globalThis.Storage

test("IPCheck/tests/regression.ts 全部通過", { timeout: 30_000 }, async (t) => {
  await import("../IPCheck/tests/regression.ts")
  const result = await finished
  t.diagnostic(`${result.passed} 項斷言通過`)
  assert.deepEqual(result.failures, [])
  assert.ok(result.passed > 100, `只執行了 ${result.passed} 項斷言`)
})
