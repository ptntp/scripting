# 漢語拼音小卡

注音／漢語拼音對照的桌面小工具，有 Scripting 與 Scriptable 兩個版本，內容和配色相同：

- 第 1 頁：韻母＋結合韻母（單獨時／拼聲母時）
- 第 2 頁：聲母＋鍵盤輸入 nv／lv（以 v 代替 ü）＋拼讀範例

建議用「特大」（直，需要 iOS 27）尺寸；「大」也能顯示，只是字比較小。其他尺寸只顯示提示。

## 檔案

| 路徑 | 說明 |
| --- | --- |
| `PinyinCard/`（這個資料夾） | Scripting 版 |
| [`scriptable/漢語拼音小卡.js`](../scriptable/漢語拼音小卡.js)（repo 根目錄） | Scriptable 原版（未修改） |

Scriptable 原版刻意放在 `PinyinCard/` 外面：Scripting 從遠端來源更新時，資料夾裡有中文檔名的檔案會安裝失敗（「儲存腳本檔案失敗」）。

兩版的內容與配色由 `tests/pinyin-card.test.mjs` 檢查是否一致，改其中一邊時另一邊也要跟著改。

## Scripting 版

### 安裝

在 Scripting 新增腳本，到腳本設定的遠端來源填入下面的網址，並設定自動更新間隔：

```
https://github.com/ptntp/scripting/tree/main/PinyinCard
```

### 使用

1. 長按主畫面 → 加入 Scripting 小工具，選「特大」或「大」尺寸，再編輯小工具選擇「漢語拼音小卡」。
2. 點右上角的〈 〉換頁，不需要另外設定。
3. 固定頁：在小工具的 Parameter 填 `1` 或 `2`，就固定顯示那一頁、不顯示按鈕。可以各放一個，再疊成智慧型堆疊上下滑動。
4. 在 Scripting 打開腳本可以調整設定，改完小工具會立刻重新整理：
   - 配色：深色青綠、淺色（PDF 小卡配色）、跟隨系統
   - 第 2 頁是否顯示拼讀範例
   - 點任何位置換頁（開啟後整個小工具都是下一頁的按鈕）
   - 整體大小（字被裁切時調小一點）
   - 注音字體、拼音字體（填 PostScript 名稱，例如 `PingFangTC-Semibold`、`AvenirNext-Bold`；留空用系統字體）
5. 設定存在 iPhone 本機，從 GitHub 自動更新腳本時不會被蓋掉。

## Scriptable 版

### 安裝

在 Scriptable 新增腳本，把 [`scriptable/漢語拼音小卡.js`](../scriptable/漢語拼音小卡.js) 的內容整段貼上，命名為「漢語拼音小卡」。也可以用 Safari 打開原始檔再拷貝：

```
https://raw.githubusercontent.com/ptntp/scripting/main/scriptable/%E6%BC%A2%E8%AA%9E%E6%8B%BC%E9%9F%B3%E5%B0%8F%E5%8D%A1.js
```

需要 Scriptable 1.8.3 以上。

### 使用

1. 加入 Scriptable 小工具（特大或大），Script 選「漢語拼音小卡」。
2. 換頁：點右上角的〈 〉。長按小工具 → 編輯小工具，把 When Interacting 設成 Run Script，按鈕才會作用。
3. 固定頁：Parameter 填 `1` 或 `2`。
4. 設定在檔案開頭的「設定」區（`THEME`、`SHOW_EXAMPLES`、`TAP_ANYWHERE_TO_FLIP`、`FONT_SCALE`、`ZHUYIN_FONT`、`PINYIN_FONT`），直接改數值。

## 兩版的差異

| 項目 | Scripting 版 | Scriptable 版 |
| --- | --- | --- |
| 換頁按鈕 | 小工具按鈕直接換頁，不用設定 | 要把 When Interacting 設成 Run Script |
| 設定 | 在 App 內調整，存在本機 | 改檔案開頭的常數 |
| 縮放 | 依小工具實際尺寸計算 | 依螢幕大小估算（440×956 實測過） |
| 在 App 內執行 | 打開設定頁，可預覽特大與大尺寸 | 依序預覽兩頁 |
| 點任何位置換頁 | 開啟後〈 〉只當提示，整個小工具都是下一頁 | 〈 〉和整個小工具都能按 |
