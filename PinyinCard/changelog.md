# 更新日誌

## 1.0.0 - 2026-12-22

- 由 Scriptable 版（`scriptable/漢語拼音小卡.js`）改寫成 Scripting 版，內容、配色與版面比例相同。
- 換頁改用 Scripting 的小工具按鈕（AppIntent），不必再把 When Interacting 設成 Run Script。
- 原版寫在檔案開頭的設定（配色、拼讀範例、點任何位置換頁、大小、字體）改成在 App 內設定，從 GitHub 自動更新時不會被蓋掉。
- 縮放改用小工具的實際尺寸（`Widget.displaySize`）計算，不再依螢幕大小估算。
