// App 頁面：調整配色、拼讀範例、換頁方式、字體大小與字體，並預覽小工具。
// 原版寫在 Scriptable 檔案開頭的設定，這裡改成在 App 內設定、存在本機，
// 所以從 GitHub 自動更新腳本時不會被蓋掉。
import {
  Button,
  HStack,
  List,
  Navigation,
  NavigationStack,
  Picker,
  Script,
  Section,
  Spacer,
  Text,
  TextField,
  Toggle,
  Widget,
  useState,
} from "scripting"
import type { Settings } from "./src/pinyin"
import { DEFAULT_SETTINGS, FONT_SCALES, VERSION, getSettings, loadPage, savePage, saveSettings } from "./src/pinyin"

const THEMES: { value: Settings["theme"]; label: string }[] = [
  { value: "teal", label: "深色青綠" },
  { value: "paper", label: "淺色" },
  { value: "auto", label: "跟隨系統" },
]

// 預覽時可切換的小工具參數（實際放到主畫面時，在「編輯小工具 → Parameter」填同樣的數字）
const PREVIEW_PARAMS: Record<string, string> = {
  "可換頁": "",
  "固定第 1 頁（韻母）": "1",
  "固定第 2 頁（聲母）": "2",
}

function scaleLabel(n: number): string {
  if (n === 1) return "原始大小"
  const pct = Math.round((n - 1) * 100)
  return pct > 0 ? `放大 ${pct}%` : `縮小 ${-pct}%`
}

function App() {
  const dismiss = Navigation.useDismiss()
  const [settings, setSettings] = useState<Settings>(getSettings())
  const [zhFont, setZhFont] = useState(settings.zhuyinFont)
  const [pyFont, setPyFont] = useState(settings.pinyinFont)
  const [page, setPage] = useState(loadPage())
  const [notice, setNotice] = useState("")

  function update(patch: Partial<Settings>) {
    const next = saveSettings({ ...settings, ...patch })
    setSettings(next)
    Widget.reloadAll()
  }

  function saveFonts() {
    update({ zhuyinFont: zhFont.trim(), pinyinFont: pyFont.trim() })
    setNotice("字體已儲存")
  }

  function resetAll() {
    const next = saveSettings(DEFAULT_SETTINGS)
    setSettings(next)
    setZhFont("")
    setPyFont("")
    Widget.reloadAll()
    setNotice("已恢復預設值")
  }

  function choosePage(n: number) {
    savePage(n)
    setPage(n)
    Widget.reloadAll()
  }

  const preview = (family: string) =>
    Widget.preview({ family: family as any, parameters: { options: PREVIEW_PARAMS, default: "可換頁" } })

  return (
    <NavigationStack>
      <List
        navigationTitle="漢語拼音小卡"
        navigationBarTitleDisplayMode="inline"
        toolbar={{ cancellationAction: <Button title="完成" action={dismiss} /> }}
      >
        <Section
          header={<Text>預覽</Text>}
          footer={<Text>預覽時可以在下方切換「可換頁」或固定某一頁。特大（直）需要 iOS 27；「大」也能顯示，只是字比較小。</Text>}
        >
          <Button title="預覽特大（直）" systemImage="rectangle.portrait" action={() => preview("systemExtraLargePortrait")} />
          <Button title="預覽大" systemImage="square" action={() => preview("systemLarge")} />
        </Section>

        <Section header={<Text>配色</Text>}>
          <Picker
            title="配色"
            value={settings.theme}
            pickerStyle="segmented"
            onChanged={(value: string) => update({ theme: value as Settings["theme"] })}
          >
            {THEMES.map((t) => <Text tag={t.value}>{t.label}</Text>)}
          </Picker>
        </Section>

        <Section
          header={<Text>內容與換頁</Text>}
          footer={<Text>點右上角的〈 〉換頁。開啟「點任何位置換頁」後，整個小工具都是下一頁的按鈕。小工具的 Parameter 填 1 或 2 就固定顯示那一頁、不顯示按鈕；可以各放一個，再疊成智慧型堆疊上下滑動。</Text>}
        >
          <Toggle title="第 2 頁顯示拼讀範例" value={settings.showExamples} onChanged={(v) => update({ showExamples: v })} />
          <Toggle title="點任何位置換頁" value={settings.tapAnywhere} onChanged={(v) => update({ tapAnywhere: v })} />
          <Picker title="目前顯示" value={page} onChanged={(value: number) => choosePage(Number(value))}>
            <Text tag={1}>第 1 頁（韻母）</Text>
            <Text tag={2}>第 2 頁（聲母）</Text>
          </Picker>
        </Section>

        <Section
          header={<Text>大小與字體</Text>}
          footer={<Text>{notice || "字體填 PostScript 名稱，例如注音 PingFangTC-Semibold、拼音 AvenirNext-Bold；留空用系統字體。字被裁切時把大小調小一點。"}</Text>}
        >
          <Picker title="整體大小" value={settings.fontScale} onChanged={(value: number) => update({ fontScale: Number(value) })}>
            {FONT_SCALES.map((n) => <Text tag={n}>{scaleLabel(n)}</Text>)}
          </Picker>
          <TextField title="注音字體" prompt="留空 = 系統字體" value={zhFont} onChanged={setZhFont}
            autocorrectionDisabled textInputAutocapitalization="never" />
          <TextField title="拼音字體" prompt="留空 = 系統粗體" value={pyFont} onChanged={setPyFont}
            autocorrectionDisabled textInputAutocapitalization="never" />
          <Button title="儲存字體" systemImage="textformat" action={saveFonts} />
        </Section>

        <Section>
          <Button title="恢復預設設定" role="destructive" action={resetAll} />
        </Section>

        <Section footer={<Text>從 GitHub 更新後，這裡的版本號會跟著變。</Text>}>
          <HStack>
            <Text>版本</Text>
            <Spacer />
            <Text foregroundStyle="secondaryLabel">{VERSION}</Text>
          </HStack>
        </Section>
      </List>
    </NavigationStack>
  )
}

async function main() {
  await Navigation.present({ element: <App /> })
  Script.exit()
}

main()
