/**
 * setup-page.tsx — One API Key 設定畫面與 Keychain 存取。
 * 金鑰只在這個畫面輸入、直接寫進 Keychain，不經過對話，也不回傳給 Agent。
 */

import {
  Navigation,
  NavigationStack,
  List,
  Section,
  SecureField,
  Button,
  Text,
  useObservable,
} from "scripting"

const KC_KEY = "withone_api_key"

/** 透過 iCloud 鑰匙圈在各裝置同步；同步不可用時退回本機。 */
const KC_SYNC: { synchronizable: boolean; accessibility: KeychainAccessibility } = {
  synchronizable: true,
  accessibility: "first_unlock",
}

function writeKey(value: string): void {
  if (!Keychain.set(KC_KEY, value, KC_SYNC)) {
    Keychain.set(KC_KEY, value)
  }
}

/** 讀取已儲存的 API Key；沒有則回傳 null。 */
export function getStoredKey(): string | null {
  const synced = Keychain.get(KC_KEY, { synchronizable: true })
  if (synced != null && synced.trim()) return synced.trim()
  const local = Keychain.get(KC_KEY)
  if (local != null && local.trim()) return local.trim()
  return null
}

/** 刪除已儲存的 API Key（同步與本機兩份都刪）。 */
export function clearStoredKey(): void {
  Keychain.remove(KC_KEY, { synchronizable: true })
  Keychain.remove(KC_KEY)
}

type SetupResult = { saved: true } | undefined

function SetupPage() {
  const dismiss = Navigation.useDismiss()
  const keyObs = useObservable("")
  const errorObs = useObservable("")

  const save = () => {
    const key = keyObs.value.trim()
    if (!key) {
      errorObs.value = "請貼上 One 的 API Key。"
      return
    }
    if (!/^sk_(live|test)_/.test(key)) {
      errorObs.value = "格式不對：One 的 API Key 以 sk_live_ 或 sk_test_ 開頭。"
      return
    }
    writeKey(key)
    dismiss({ saved: true })
  }

  return (
    <NavigationStack>
      <List
        navigationTitle="設定 One API Key"
        navigationBarTitleDisplayMode="inline"
        toolbar={{
          cancellationAction: <Button title="取消" action={() => dismiss()} />,
        }}
      >
        <Section
          header={<Text>API Key</Text>}
          footer={
            <Text>
              到 app.withone.ai → Developers → API keys 建立金鑰後貼上。金鑰只存在本機 Keychain（iCloud 鑰匙圈同步），不會傳給 Agent 或出現在對話中。
            </Text>
          }
        >
          <SecureField title="API Key" value={keyObs} prompt="sk_live_…" />
        </Section>
        <Section>
          {errorObs.value ? <Text foregroundStyle="red">{errorObs.value}</Text> : null}
          <Button title="儲存" action={save} />
        </Section>
      </List>
    </NavigationStack>
  )
}

/** 顯示設定畫面；使用者按下儲存回傳 true，取消回傳 false。 */
export async function promptForKey(): Promise<boolean> {
  const result = await Navigation.present<SetupResult>({ element: <SetupPage /> })
  return result?.saved === true
}
