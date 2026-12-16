// app_intents.tsx — 小工具按鈕的動作：翻看其他站（中、大尺寸）
import { AppIntentManager, AppIntentProtocol, Widget } from "scripting"
import { BrowseDir, browse } from "./f1"

/** 上一站／下一站／回本站：記下要顯示的站（1 小時沒再按就自動回本站），再重新整理小工具 */
export const BrowseRaceIntent = AppIntentManager.register({
  name: "F1BrowseRaceIntent",
  protocol: AppIntentProtocol.AppIntent,
  perform: async (dir: BrowseDir) => {
    await browse(dir)
    Widget.reloadAll()
  },
})
