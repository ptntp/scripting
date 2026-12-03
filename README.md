# scripting

個人使用的 [Scripting](https://scriptingapp.github.io/) 腳本。

## 腳本

| 資料夾 | 說明 |
| --- | --- |
| [`f1-widget/`](f1-widget/) | F1 小工具：下一節倒數、賽道路線圖、比賽週末賽程與天氣、積分榜、正賽結果（主畫面＋鎖定畫面） |
| [`BahaCheck/`](BahaCheck/) | Baha Check：巴哈姆特每日自動簽到，並自動執行公會簽到、動畫瘋答題、廣告雙倍。小型顯示簽到狀態與連續天數，中型另外顯示其他三項 |
| [`ControlDCheck/`](ControlDCheck/) | ControlD Check：Control D 封鎖比例與查詢統計、端點在線狀態、最常被擋的網域，並檢查這支 iPhone 的 DNS 是否走 Control D（主畫面小／中／大＋鎖定畫面） |
| [`LinkilaShort/`](LinkilaShort/) | Linkila 短網址：在 Safari 等 App 按「分享」就把網頁縮短成 Linkila 短網址並自動拷貝，可先去除追蹤碼、抓網頁標題、分享時挑選網域與自訂短碼；也能在捷徑中使用 |
| [`userscripts/`](userscripts/) | 瀏覽器 userscript（Tampermonkey）：X 追蹤狀態標記，在貼文頭像上標示你是否追蹤對方 |
| [`IPCheck/`](IPCheck/) | 網路診斷雷達：出口 IP、純淨度、國際／台灣延遲、HTTP/3、串流與 AI 解鎖檢測、Surge 節點與策略，附小／中／大型小工具；另有 IP 詳細檢測頁（多來源位置對照、風險評分、WebRTC 洩漏檢查） |

## 在 iPhone 上安裝（自動同步）

在 Scripting 新增腳本，到腳本設定的遠端來源填入該資料夾網址，並設定自動更新間隔：

```
https://github.com/ptntp/scripting/tree/main/f1-widget
https://github.com/ptntp/scripting/tree/main/IPCheck
https://github.com/ptntp/scripting/tree/main/BahaCheck
https://github.com/ptntp/scripting/tree/main/ControlDCheck
https://github.com/ptntp/scripting/tree/main/LinkilaShort
```

之後在 GitHub 上修改檔案並 commit，iPhone 會在下次檢查時自動更新（最短每 30 分鐘檢查一次）。

## IPCheck 搭配 Surge（選用）

1. 在 Surge 設定檔的 `[General]` 加入 `http-api = 你的金鑰@127.0.0.1:6171`。
2. 開啟 IPCheck，在主頁最下方的「Surge HTTP API」填入相同金鑰。金鑰只儲存在裝置上。
3. 需要定時診斷與通知時，在 Surge 以網址安裝模組：

```
https://raw.githubusercontent.com/ptntp/scripting/main/IPCheck/surge/ipcheck-radar.sgmodule
```

4. 想讓小工具直接顯示 Surge 端依策略檢測的結果：在模組參數加上 `SYNC=你的網址`（任何可接收 JSON 的 KV／Worker／NAS），再把同一個網址填到 IPCheck 的「Surge 快照網址」。快照內含出口 IP，只會送到你指定的網址。

## Baha Check 使用方式

1. 開啟 Baha Check，輸入巴哈姆特帳號、密碼；有開兩步驟驗證的話，再填入驗證器的金鑰（16 碼 Base32，或整段 `otpauth://` 網址）。這些資料只存在 iPhone 的 Keychain，不會寫進這個 repo。
2. 填了金鑰後，頁面會顯示「目前驗證碼」，可以和驗證器 App 對照是否一致。
3. 在主畫面加入 Scripting 的小工具並選 Baha Check：小工具每次更新時會自動簽到，已簽到顯示連續簽到天數；自動簽到失敗或還沒輪到更新時顯示「尚未簽到」，點一下就會立即簽到。
4. 公會簽到、動畫瘋答題、廣告雙倍也會在小工具每次更新時自動執行，結果顯示在中型小工具。廣告雙倍在主站簽到後自動開始，約 1 分鐘後的更新再領獎勵；動畫瘋答案取自每天公布答案的小屋文章，公布前顯示「答案未公布」，約 30 分鐘自動重試。更新時間由 iOS 安排，可能延後；想立刻完成可點中型小工具全部執行。
5. 帳密被拒時，小工具當天不會在背景重試登入（避免帳號被鎖），修正後點小工具或在 App 內按「立即簽到」即可。

## ControlD Check 使用方式

1. 到 Control D 網頁版 Preferences → API 建立 API Token，權限選 **Read** 就夠用。
2. 開啟 ControlD Check，把 Token 貼到「API Token」欄位後按儲存。Token 只存在 iPhone 的 Keychain，不會寫進這個 repo。
3. 在主畫面或鎖定畫面加入 Scripting 的小工具並選 ControlD Check。小工具參數可填 `today`、`24h`、`7d`、`30d` 指定統計區間，留空就跟隨 App 裡的設定。
4. 右上角盾牌是這支 iPhone 的 DNS 路徑：綠色代表有走 Control D，橘色代表沒走（用 `verify.controld.com` 判斷，這個網域只有經過 Control D 的 DNS 才解析得到）。開著 Surge 等 VPN 時，結果反映的是 VPN 實際使用的 DNS。
5. 統計需要端點有開啟分析紀錄（Analytics）；全部端點都沒開時，App 會提示。

## Linkila Short 使用方式

1. 到 Linkila 後台建立 API 金鑰。
2. 開啟 Linkila Short，把金鑰貼到「API 金鑰」欄位後按儲存。金鑰只存在 iPhone 的 Keychain，不會寫進這個 repo。儲存後會自動讀取帳號的網域。
3. 在 Scripting 編輯器點上方的腳本名稱，打開 Intent 設定（Intent Settings），勾選 **URL** 與 **Text**，Linkila Short 才會出現在分享表單。
4. 看網頁時按「分享」→ Scripting → Linkila Short：短網址會自動拷貝到剪貼簿，並跳通知顯示短網址與網頁標題。沒有分享內容時會改讀剪貼簿裡的網址。
5. 網域：在「分享時可選的網域」勾 2 個以上，分享時會跳選單讓你挑；只勾 1 個就直接用；都不勾就自動選（優先用驗證過的自訂網域）。
6. 選項：縮短前清理網址（沿用 CleanURL：先還原 Facebook／Threads 的分享連結，再移除 utm_、fbclid、si 等追蹤參數；`#` 之後的內容會保留）、抓網頁標題當連結標題、分享時詢問自訂短碼。App 頁面也能手動縮短網址，並列出最近 30 筆短網址，點一下拷貝。
7. 也可以在捷徑裡加入 Scripting 的執行腳本動作並選 Linkila Short，把網址當輸入，短網址會以文字回傳。

## X 追蹤狀態標記（Tampermonkey）

電腦瀏覽器裝好 Tampermonkey 後，打開下面的網址，Tampermonkey 會跳出安裝頁面，按「安裝」即可：

```
https://raw.githubusercontent.com/ptntp/scripting/main/userscripts/x-follow-badge.user.js
```

之後 repo 裡的腳本更新並提高 `@version`，Tampermonkey 會依「檢查更新」的間隔自動更新。

頭像標示：綠框＋✓ 已追蹤、綠框＋⇄ 互追、藍色＋ 對方追蹤你、紅色 ✕ 未追蹤。可在腳本開頭的 `CONFIG` 調整（例如關掉未追蹤的紅 ✕）。追蹤關係直接讀取 X 網頁本來就會載入的資料，不額外呼叫 API，也不會傳到外部。

## 致謝

F1 Widget 參考以下來源建立，感謝他們給我的靈感：

- **jolpica-f1**：https://github.com/jolpica/jolpica-f1
- **Scripting**：https://scriptingapp.github.io/zh/guide/Quick%20Start
- **F1-Scriptable-Widget**：https://github.com/archive-sh/F1-Scriptable-Widget/blob/main/F1%20Widget%20OfficialF1.js
- **FastF1**：https://github.com/theOehrly/Fast-F1

IPCheck 以「網路診斷雷達」為主體，併入 IP-Media 的解鎖判定邏輯，全部改寫為繁體中文（台灣用語），並移除中國來源、改用台灣與國際常用端點：

- **IP-Media（流媒體解鎖檢測）**：https://github.com/iam-Kristen/Scripting
- **網路診斷雷達**：https://github.com/ByteValley/NetTool

Baha Check 的登入與簽到流程參考：

- **BahamutDailyBonus（Surge 模組）**：https://github.com/jkgtw/Surge/blob/master/Modules/BahamutDailyBonus.sgmodule
- **BahamutDailyBonus.js**：https://github.com/jkgtw/Surge/blob/master/JS/BahamutDailyBonus.js（原作 NobyDa）

ControlD Check 的小工具設計與 API 用法參考：

- **ControlHub（Control D 第三方 App）**：https://apps.apple.com/app/id6475387909
- **Control D API 文件**：https://docs.controld.com
- **Control D Manager for Home Assistant**（統計 API 的實測紀錄）：https://github.com/ccpk1/controld-manager-ha
- **ctrld**（`verify.controld.com` 驗證方式）：https://github.com/Control-D-Inc/ctrld

Linkila Short 的 API 用法參考：

- **Linkila API**：https://app.linkila.com/integrations/api/v1/
- **Linkila Developers**：https://linkila.com/developers/

資料來源與第三方授權聲明請見 [`f1-widget/README.md`](f1-widget/README.md)。
