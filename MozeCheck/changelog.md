# 更新日誌

## 1.0.0 - 2026-12-17

- 第一版：依 MOZE 4.4.5 的實際請求（`POST https://sync.moze.app/api/v1/check-ins`）每日簽到，日期與時差跟著手機時區。
- 從剪貼簿貼上 Surge 抓到的請求標頭（也支援 cURL、HAR、Surge 匯出的 model.json），自動取出 session-token、uuid、identity-token、user-agent，只存在本機 Keychain。
- 小工具：小型顯示簽到狀態與連續天數；中型另外顯示最長連續、星星餘額、下次獎勵或待領獎勵。每次更新時今天還沒簽到就自動簽到，失敗約 15 分鐘後再試；憑證失效（401／403）時停止背景重試，重新貼上後恢復。
- 捷徑入口（`intent.tsx`）：「執行腳本」選 MOZE Check，不開畫面就簽到，結果以文字回傳並發通知（輸入 `silent` 或「靜音」不發通知）。
- 測試 14 項。
