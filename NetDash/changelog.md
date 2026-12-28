# 更新日誌

## 1.0.0 - 2026-12-28

- 首版。把 [Nagarjun04/NetDash](https://github.com/Nagarjun04/NetDash) v3.0.0（Scriptable）改寫成 Scripting 腳本，介面、通知與診斷報告改為繁體中文。
- 小工具：小型、中型（Dot Deck／Dot Count）、大型，三種配色（Vermilion、Mono、Matrix）。版面與配色可在 App 設定，或用小工具參數個別指定。
- 沿用原版的檢測項目：公網 IP、DNS、IPv6、延遲波形與統計、VPN 推測、六項檢查、測速、家中基準、事件記錄、診斷報告，以及三種通知。
- 和原版不同的地方：
  - 區網 IP 與連線類型自動偵測，捷徑只需要傳 Wi-Fi 名稱（原版的 JSON 也相容）。
  - 連不上時標示 `CACHE` 並記進失敗比例；原版會繼續顯示上次的 `SAFE`，失敗比例也不會增加。
  - 被 Wi-Fi 登入頁擋住、拿不到公網 IP 時也會通知；原版這時不會通知。
  - 用行動網路時不拿 ASN 和家裡比較，避免誤判成 VPN 開啟，改看國家。
  - 家裡本來就用公用 DNS（例如 Control D）時，不判斷為 DNS 洩漏。
  - 測速只採計完整下載的結果；被限流時不會存成錯誤的數字。
- 新增 `tests/netdash.test.mjs`（21 項）。
