# 更新日誌

## 1.0.0 - 2026-12-03

- 首版。在 Safari 等 App 按「分享」→ Scripting → Linkila Short，就把目前網頁縮短成 Linkila 短網址，自動拷貝到剪貼簿並跳通知，類似 Linkila 的 Chrome 擴充功能。
- 輸入來源依序為：分享的網址、分享的文字、捷徑參數、剪貼簿；結果也會以文字回傳給捷徑。
- 縮短前去除追蹤碼：沿用 CleanURL 的規則（utm_、fbclid、gclid、si、igsh、X 的 s／t 等），並在本機拆開 l.facebook.com 外連、把 story.php 改成貼文網址。和 CleanURL 不同的是 `#` 之後的內容會保留，避免 `#gid=`、`#/route` 這類網址失效。
- 抓網頁標題（`<title>`，沒有就用 `og:title`）當作連結標題；抓不到或逾時不影響建立。
- 網域可選「自動」（優先用驗證過的自訂網域）、指定網域或 Linkila 預設網域；可選擇分享時詢問自訂短碼。
- App 頁面可手動縮短網址，並列出最近 30 筆短網址，點一下拷貝。
