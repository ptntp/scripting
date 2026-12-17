// 小工具按鈕觸發的動作。
import { AppIntentManager, AppIntentProtocol, Widget } from "scripting"
import { runCheckIn } from "./src/moze"

/** 點小工具：立即簽到（今天已簽過也只會回傳目前狀態）→ 重新整理小工具。 */
export const CheckInIntent = AppIntentManager.register({
  name: "MozeCheckInIntent",
  protocol: AppIntentProtocol.AppIntent,
  perform: async (_: undefined) => {
    await runCheckIn()
    Widget.reloadAll()
  },
})
