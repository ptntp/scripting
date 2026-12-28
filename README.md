# scripting

個人使用的 [Scripting](https://scriptingapp.github.io/) 腳本。

## 腳本

| 資料夾 | 說明 |
| --- | --- |
| [`f1-widget/`](f1-widget/) | F1 小工具：下一節倒數、賽道路線圖、比賽週末賽程與天氣、積分榜、正賽結果（主畫面＋鎖定畫面） |
| [`BahaCheck/`](BahaCheck/) | Baha Check：巴哈姆特每日自動簽到，並自動執行公會簽到、動畫瘋答題、廣告雙倍。小型顯示簽到狀態與連續天數，中型另外顯示其他三項；也能用捷徑每天定時執行 |
| [`MozeCheck/`](MozeCheck/) | MOZE Check：MOZE 記帳每日自動簽到。小型顯示簽到狀態與連續天數，中型另外顯示最長連續、星星餘額與下次獎勵；也能用捷徑每天定時執行 |
| [`ControlDCheck/`](ControlDCheck/) | ControlD Check：Control D 封鎖比例與查詢統計、端點在線狀態、最常被擋的網域，並檢查這支 iPhone 的 DNS 是否走 Control D（主畫面小／中／大＋鎖定畫面） |
| [`LinkilaShort/`](LinkilaShort/) | Linkila 短網址：在 Safari 等 App 按「分享」就把網頁縮短成 Linkila 短網址並自動拷貝，可先去除追蹤碼、抓網頁標題、分享時挑選網域與自訂短碼；也能在捷徑中使用 |
| [`userscripts/`](userscripts/) | 瀏覽器 userscript（Tampermonkey）：X 追蹤狀態標記，在貼文頭像上標示你是否追蹤對方 |
| [`IPCheck/`](IPCheck/) | 網路診斷雷達：出口 IP、純淨度、國際／台灣延遲、HTTP/3、串流與 AI 解鎖檢測、Surge 節點與策略，附小／中／大型小工具；另有 IP 詳細檢測頁（多來源位置對照、風險評分、WebRTC 洩漏檢查） |
| [`AIUsage/`](AIUsage/) | AI Usage（StarYunLee 原作的修改版）：Claude、Codex、Grok 等多帳號 AI 用量，小工具（含多帳號看板）改成 Claude 官方風格的圓圈進度，可在設定切回長條 |
| [`PinyinCard/`](PinyinCard/) | 漢語拼音小卡：注音／漢語拼音對照小工具（韻母、結合韻母、聲母、nv／lv、拼讀範例），右上角換頁或固定顯示某一頁 |
| [`NetDash/`](NetDash/) | NetDash：點陣風格的網路小工具，顯示公網 IP、DNS、延遲波形、VPN 判斷與連線檢查，VPN 中斷、IP 變更或遇到 Wi-Fi 登入頁時通知（主畫面小／中／大，中型有兩種版面、三種配色） |
| [`scriptable/`](scriptable/) | Scriptable 版腳本：漢語拼音小卡的原版 |

## Agent 技能

| 資料夾 | 說明 |
| --- | --- |
| [`skills/withone/`](skills/withone/) | One（withone.ai）：讓 Scripting 的 Agent 透過 One 操作你連結的 app（Gmail、Google Calendar、Notion、Slack、GitHub 等），用 API Key 取代 Scripting 連不上的 One 遠端 MCP |

## 在 iPhone 上安裝（自動同步）

在 Scripting 新增腳本，到腳本設定的遠端來源填入該資料夾網址，並設定自動更新間隔：

```
https://github.com/ptntp/scripting/tree/main/f1-widget
https://github.com/ptntp/scripting/tree/main/IPCheck
https://github.com/ptntp/scripting/tree/main/BahaCheck
https://github.com/ptntp/scripting/tree/main/MozeCheck
https://github.com/ptntp/scripting/tree/main/ControlDCheck
https://github.com/ptntp/scripting/tree/main/LinkilaShort
https://github.com/ptntp/scripting/tree/main/AIUsage
https://github.com/ptntp/scripting/tree/main/PinyinCard
https://github.com/ptntp/scripting/tree/main/NetDash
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
6. 不靠小工具也能每天自動跑：在「捷徑」App →「自動化」→ 新增「特定時間」（每天）、選「立即執行」，動作加入 Scripting 的「執行腳本」並選 Baha Check。它不開畫面，直接簽到、公會、答題、廣告雙倍（廣告會等約 30 秒），完成後發通知並把結果以文字回傳；輸入文字 `silent` 或「靜音」就不發通知。建議設兩個時間，例如 00:10 和 12:00：答案文章通常白天才公布，第二次會補答題，也會補領上次被中斷的廣告。
7. 如果「執行腳本」的腳本清單裡找不到 Baha Check，先在 Scripting 編輯器點上方的腳本名稱打開 Intent 設定，勾選 **Text**。清單整個是空的時，改用「打開 URL」動作開啟 `scripting://run/Baha%20Check?action=run`：會打開 App 並自動全部執行（需要手機解鎖）。

## MOZE Check 使用方式

1. 用 Surge 抓 MOZE 的請求：MITM 主機名稱要包含 `sync.moze.app`，打開擷取後到 MOZE 開啟簽到頁。在最近請求找到 `sync.moze.app/api/v1/check-ins`，進請求詳情拷貝「請求標頭」。
2. 開啟 MOZE Check，按「從剪貼簿貼上請求標頭」，會自動取出 `session-token`、`uuid`、`identity-token` 與 `user-agent`。也可以貼 cURL 或 Surge 匯出的 `model.json` 內容。這些值只存在 iPhone 的 Keychain，不會寫進這個 repo。
3. 按「立即簽到」確認可用：會顯示連續簽到天數、星星餘額與下次獎勵。今天已經在 MOZE 簽過也不會出錯，只會顯示「已簽到」。
4. 在主畫面加入 Scripting 的小工具並選 MOZE Check：每次更新時今天還沒簽到就自動簽到；失敗約 15 分鐘後再試，點小工具可以立即簽到。中型另外顯示最長連續、星星餘額、下次獎勵，有待領獎勵時提醒你開 MOZE 領取。
5. 不靠小工具也能每天自動跑：在「捷徑」App →「自動化」→ 新增「特定時間」（每天，例如 00:10）、選「立即執行」，動作加入 Scripting 的「執行腳本」並選 MOZE Check。完成後發通知並把結果以文字回傳；輸入文字 `silent` 或「靜音」就不發通知。清單裡找不到 MOZE Check 時，先在 Scripting 編輯器點腳本名稱打開 Intent 設定，勾選 **Text**；清單整個是空的時，改用「打開 URL」開啟 `scripting://run/MOZE%20Check?action=run`。
6. 簽到用手機時區的當地日期送出，出國時也跟著當地換日。小工具顯示「憑證失效」時（例如在 MOZE 登出或換了手機），重新抓一次請求標頭貼上即可，背景會停止重試直到更新憑證。
7. 也有 Surge 版：在 Surge 以網址安裝模組 `https://raw.githubusercontent.com/ptntp/self-rule/refs/heads/main/surge/moze-checkin.sgmodule`，打開 MOZE 一次就會自動取得憑證，每天定時簽到並通知（時間與通知方式可在模組參數調整）。兩邊可以同時使用，誰先簽到都可以。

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
6. 選項：縮短前清理網址（沿用 CleanURL v7 規則並補上 Trackless Links 的參數：先還原 Facebook／Threads 的分享連結，再移除 utm_、fbclid、si 等追蹤參數；`#` 之後的內容會保留）、抓網頁標題當連結標題、分享時詢問自訂短碼。App 頁面也能手動縮短網址，並列出最近 30 筆短網址，點一下拷貝。
7. 也可以在捷徑裡加入 Scripting 的執行腳本動作並選 Linkila Short，把網址當輸入，短網址會以文字回傳。

## 漢語拼音小卡使用方式

1. 在主畫面加入 Scripting 小工具，選「特大」（直）或「大」尺寸，再選漢語拼音小卡。點右上角的〈 〉換頁。
2. 小工具的 Parameter 填 `1` 或 `2` 就固定顯示那一頁、不顯示按鈕，可以各放一個疊成智慧型堆疊。
3. 在 Scripting 打開腳本可以調整配色、拼讀範例、點任何位置換頁、整體大小與字體；設定存在本機，自動更新不會蓋掉。
4. Scriptable 原版放在 [`scriptable/PinyinCard.js`](scriptable/)，安裝方式與兩版差異見 [`PinyinCard/README.md`](PinyinCard/README.md)。

## NetDash 使用方式

1. 在主畫面加入 Scripting 的小工具並選 NetDash，有小、中、大三種尺寸。中型有 Dot Deck（詳細資訊）和 Dot Count（大字延遲）兩種版面。
2. 配色與中型版面在 App 裡設定；小工具參數可以個別指定，例如 `count`、`mono`、`count matrix`，留空就跟隨 App。
3. 建議在家連 Wi-Fi、關閉 VPN 時，到 App 按「把目前的網路設為基準」。之後出口業者或國家不同時，才能判斷 VPN 是否開啟、DNS 是否洩漏。
4. VPN 狀態是推測的：看出口業者、是否走 Cloudflare WARP、和家中基準的差異。只開 Surge 但走直連時，出口和平常一樣，會顯示 `DIRECT`。
5. 狀態：`SAFE` 全部通過、`WARN` 有警告、`RISK` 有項目失敗、`CACHE` 目前連不上而顯示上次資料。檢查代號：`PRT` Wi-Fi 登入頁、`TLS` 加密連線、`DNS` 洩漏、`V6` IPv6 外露、`LAT` 延遲超過 450 ms、`WIF` Wi-Fi 名稱和家裡不同。
6. 數值：`AVG` 平均延遲、`J` 抖動、`L` 失敗比例、`CHG` 公網 IP 變更次數、`SPD` 上次測速。波形越高越慢，整排紅色是連線失敗。
7. 想顯示 Wi-Fi 名稱（選用）：在「捷徑」建立 Wi-Fi「加入」的自動化，取得網路名稱後，交給 Scripting 的「執行腳本」並選 NetDash。原版的 JSON 格式也能用。清單裡找不到 NetDash 時，先在 Scripting 編輯器點腳本名稱打開 Intent 設定，勾選 **Text**。沒有輸入時會檢測一次並回傳診斷報告。
8. 隱私：檢測時會連到 Cloudflare、ipify、IPinfo、ip-api（查 DNS，HTTP）與 Apple 登入頁檢查（HTTP）；記錄只存在本機。

## One 技能使用方式

One 的遠端 MCP（`https://mcp.withone.ai/mcp`）只接受 OAuth 登入，Scripting 的 MCP 伺服器設定只有 None／Bearer Token／API Key，所以連不上。這個技能改用 One 的 API Key 呼叫 One REST API，流程和 One MCP 相同：列出連線 → 找動作 → 執行。

1. 到 One 後台 Developers → API keys（`app.withone.ai/developers/api-keys`）建立 API Key，複製 `sk_live_` 開頭的金鑰。可在 Configure access 限制這把 key 能碰哪些 app、權限到哪裡。
2. 在 iPhone 上開啟下面的連結，把技能匯入 Scripting：

```
https://scripting.fun/import_skills?urls=%5B%22https%3A%2F%2Fgithub.com%2Fptntp%2Fscripting%2Ftree%2Fmain%2Fskills%2Fwithone%22%5D
```

3. 在 Agent 對話中請它「用 One 列出我的連線」。第一次會跳出設定畫面，貼上金鑰按儲存即可。金鑰只存在 iPhone 的 Keychain（iCloud 鑰匙圈同步），不會出現在對話中，也不會寫進這個 repo。
4. 之後直接說要做的事，例如「用 One 查我最新 5 封 Gmail」。寄信、發訊息、修改或刪除資料前，Agent 會先向你確認；沒有確認時腳本不會送出。
5. 要換金鑰時請 Agent 執行 One 技能的 `setup`，要刪除金鑰則執行 `reset`。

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

One 技能的 API 用法與技能格式參考：

- **One 文件（API keys、MCP）**：https://www.withone.ai/docs/api-keys 、https://www.withone.ai/docs/mcp
- **@withone/mcp**（One 本機 MCP 套件，REST 呼叫方式）：https://www.npmjs.com/package/@withone/mcp
- **ScriptingApp/skills**（技能格式，Keychain 設定畫面沿用 telegram-bot 的寫法）：https://github.com/ScriptingApp/skills

資料來源與第三方授權聲明請見 [`f1-widget/README.md`](f1-widget/README.md)。

AI Usage 修改自以下專案（MIT 授權），只加上圓圈進度樣式：

- **AI Usage**：https://github.com/StarYunLee/Scripting（作者 StarYunLee）

NetDash 改寫自以下 Scriptable 腳本，沿用其版面設計、檢查項目與判斷方式，程式碼依 Scripting 重新撰寫：

- **NetDash v3.0.0**：https://github.com/Nagarjun04/NetDash（作者 Nagarjun04，原專案未附授權條款）
