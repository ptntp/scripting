// 小工具右上角〈 〉換頁按鈕的動作。
import { AppIntentManager, AppIntentProtocol, Widget } from "scripting"
import type { PageDir } from "./src/pinyin"
import { flip } from "./src/pinyin"

/** 換到上一頁或下一頁，記下頁碼後重新整理小工具 */
export const FlipPageIntent = AppIntentManager.register({
  name: "PinyinCardFlipPageIntent",
  protocol: AppIntentProtocol.AppIntent,
  perform: async (dir: PageDir) => {
    flip(dir === "prev" ? "prev" : "next")
    Widget.reloadAll()
  },
})
