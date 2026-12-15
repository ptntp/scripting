# 更新日誌

## 1.4.0 - 2026-12-08

- 追蹤參數加入補充清單（Trackless Links 篩選器裡 CleanURL v7 沒有的參數），全站移除：ef_id、kclickid、mkwid、pcrid、pk_campaign、pk_kwd、pk_medium、pk_source、redirect_log_mongo_id、redirect_mongo_id、sb_referer_host、vero_conv、vero_id、wickedid、zanpid，以及自訂的 avpt、lqvp。
- 補充清單和 CleanURL 規則分開存放（`EXTRA_GLOBAL_PARAMS`），之後更新 CleanURL 規則時不會互相覆蓋。
- 測試新增 1 項，Linkila Short 共 37 項、全部 127 項通過。

## 1.3.0 - 2026-12-08

- 追蹤參數規則更新為 CleanURL TrackingParamRules v7（2026-11-20）：全站新增 mc_cid、_gl、gclsrc、yclid、twclid、twclkd、ttclid、srsltid、wbraid、gbraid、spm、soc_src、soc_trk、s_kwcid、_hsenc、_hsmi、mkt_tok、scid、dm_i、epik、rdt_cid、li_fat_id、hpir、http_ref、g_st；Instagram 新增 igsi、stkn、mdxt、rpxt、bqrl、jplx、evlk、__instagram_share_token__。
- 網站專屬參數改用 hostParams 對照表，含子網域（例如 mobile.twitter.com、www.instagram.com）。
- 測試新增 2 項，Linkila Short 共 36 項、全部 126 項通過。

## 1.2.0 - 2026-12-03

- 縮短前的網址清理補齊 CleanURL 的連網還原：Facebook 的 `/share/` 連結、`fb.watch`、沒有 `u` 參數的 `l.facebook.com` 外連，以及 Threads 的 `/share/` 連結，會先讀轉址目的地還原成原始網址，再去追蹤碼後縮短。
- 讀轉址時要求不跟隨轉址並讀 `Location`；如果平台仍跟隨了轉址，改用最終網址，落到 Facebook 登入頁時從 `next` 取回原本的網址。Threads 只接受 `/@帳號/post/…` 的貼文網址，登入頁不算還原。
- 連不上網時用本機清理的結果，不會中斷縮短。
- 通知與 App 頁面會顯示「已還原分享連結、去除 N 個追蹤參數」。
- 測試新增 8 項，合計 114 項通過。

## 1.1.0 - 2026-12-03

- 網域改成複選：在「分享時可選的網域」勾 2 個以上，分享時會跳選單讓你挑網域；只勾 1 個就直接用；都不勾就自動選（優先用驗證過的自訂網域）。
- App 頁面手動縮短時，勾了多個網域也能逐次選擇要用哪一個。
- 1.0.0 選過的單一網域會自動轉成勾選狀態；帳號裡已經找不到的網域會標示出來，點一下即可取消勾選。
- 測試新增 4 項，合計 106 項通過。

## 1.0.0 - 2026-12-03

- 首版。在 Safari 等 App 按「分享」→ Scripting → Linkila Short，就把目前網頁縮短成 Linkila 短網址，自動拷貝到剪貼簿並跳通知，類似 Linkila 的 Chrome 擴充功能。
- 輸入來源依序為：分享的網址、分享的文字、捷徑參數、剪貼簿；結果也會以文字回傳給捷徑。
- 縮短前去除追蹤碼：沿用 CleanURL 的規則（utm_、fbclid、gclid、si、igsh、X 的 s／t 等），並在本機拆開 l.facebook.com 外連、把 story.php 改成貼文網址。和 CleanURL 不同的是 `#` 之後的內容會保留，避免 `#gid=`、`#/route` 這類網址失效。
- 抓網頁標題（`<title>`，沒有就用 `og:title`）當作連結標題；抓不到或逾時不影響建立。
- 網域可選「自動」（優先用驗證過的自訂網域）、指定網域或 Linkila 預設網域；可選擇分享時詢問自訂短碼。
- App 頁面可手動縮短網址，並列出最近 30 筆短網址，點一下拷貝。
