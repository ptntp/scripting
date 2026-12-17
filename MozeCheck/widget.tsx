// 小型：簽到狀態與連續天數。
// 中型：左邊簽到狀態，右邊最長連續、星星餘額、下次獎勵、待領獎勵。
// 小工具每次更新時，今天還沒簽到就自動簽到；失敗或還沒輪到更新時，點小工具立即簽到。
import { Button, HStack, Image, Rectangle, Spacer, Text, VStack, Widget } from "scripting"
import { CheckInIntent } from "./app_intents"
import type { DayState, WidgetState } from "./src/moze"
import { autoCheckIn, getState, hasCredentials, localDate, nextReload, rewardText, widgetStateOf } from "./src/moze"

const BRAND = "#4C6EF5"
const GREEN = "#2EB872"
const ORANGE = "#FF8A00"
const RED = "#FF5A5F"
const GOLD = "#F5A524"
const BG = { light: "#FFFFFF", dark: "#16181D" } as const
const DIVIDER = "rgba(142,142,147,0.3)"
const FILL = { maxWidth: "infinity", maxHeight: "infinity" } as const

function Header({ icon, color }: { icon?: string; color?: string }) {
  return (
    <HStack spacing={5}>
      <Image systemName="calendar.badge.checkmark" font={12} foregroundStyle={BRAND} />
      <Text font={13} fontWeight="semibold">MOZE</Text>
      <Spacer />
      {icon ? <Image systemName={icon} font={15} foregroundStyle={color} /> : null}
    </HStack>
  )
}

function TapHint({ title }: { title: string }) {
  return (
    <HStack spacing={4} padding={{ horizontal: 10, vertical: 5 }}
      widgetBackground={{ style: BRAND, shape: { type: "capsule" } }}>
      <Image systemName="hand.tap.fill" font={11} foregroundStyle="white" />
      <Text font={12} fontWeight="semibold" foregroundStyle="white" lineLimit={1}>{title}</Text>
    </HStack>
  )
}

/** 背景放在最外層；有 intent 時整張卡（含空白處）都可以點。 */
function Card({ children, intent }: { children: any; intent?: any }) {
  const body = (
    <VStack alignment="leading" spacing={4} frame={{ ...FILL, alignment: "topLeading" }} contentShape="rect">
      {children}
    </VStack>
  )
  return (
    <VStack padding={14} frame={FILL} widgetBackground={BG}>
      {intent ? <Button intent={intent} buttonStyle="plain">{body}</Button> : body}
    </VStack>
  )
}

function Days({ days, size }: { days: number; size: number }) {
  return (
    <HStack alignment="lastTextBaseline" spacing={3}>
      <Text font={size} fontWeight="bold" fontDesign="rounded" lineLimit={1} minScaleFactor={0.5}>{String(days)}</Text>
      <Text font={15} fontWeight="semibold" foregroundStyle="secondaryLabel">天</Text>
    </HStack>
  )
}

function statusIcon(view: WidgetState): { icon: string; color: string } {
  if (view.kind === "signed") return { icon: "checkmark.seal.fill", color: GREEN }
  if (view.kind === "error") return { icon: "exclamationmark.triangle.fill", color: RED }
  return { icon: "exclamationmark.circle.fill", color: ORANGE }
}

function SetupView() {
  return (
    <Card>
      <Header />
      <Spacer />
      <Text font={16} fontWeight="semibold">尚未設定</Text>
      <Text font={12} foregroundStyle="secondaryLabel">開啟 App 貼上 MOZE 的請求標頭</Text>
    </Card>
  )
}

// ── 小型 ──

function SmallView({ view }: { view: WidgetState }) {
  const { icon, color } = statusIcon(view)
  switch (view.kind) {
    case "setup":
      return <SetupView />
    case "signed": {
      const s = view.state
      return (
        <Card>
          <Header icon={icon} color={color} />
          <Spacer />
          <Text font={15} fontWeight="semibold" foregroundStyle={GREEN}>今日已簽到</Text>
          <Text font={12} foregroundStyle="secondaryLabel">連續簽到</Text>
          <Days days={s.streak} size={36} />
          {s.nextRewardDays > 0
            ? <Text font={11} foregroundStyle="secondaryLabel" lineLimit={1} minScaleFactor={0.8}>{`下次獎勵 ${rewardText(s)}`}</Text>
            : null}
        </Card>
      )
    }
    case "error":
      return (
        <Card intent={CheckInIntent(undefined)}>
          <Header icon={icon} color={color} />
          <Spacer />
          <Text font={15} fontWeight="semibold" foregroundStyle={RED}>無法簽到</Text>
          <Text font={11} foregroundStyle="secondaryLabel" lineLimit={3}>{view.message}</Text>
          <Spacer />
          <TapHint title="點擊重試" />
        </Card>
      )
    default:
      return (
        <Card intent={CheckInIntent(undefined)}>
          <Header icon={icon} color={color} />
          <Spacer />
          <Text font={24} fontWeight="bold" foregroundStyle={ORANGE}>尚未簽到</Text>
          <Spacer />
          <TapHint title="點擊簽到" />
        </Card>
      )
  }
}

// ── 中型 ──

function InfoRow({ icon, color, title, value, valueColor }: { icon: string; color: string; title: string; value: string; valueColor?: string }) {
  return (
    <HStack spacing={8}>
      <VStack frame={{ width: 26, height: 26 }}
        widgetBackground={{ style: "rgba(76,110,245,0.14)", shape: { type: "rect", cornerRadius: 7 } }}>
        <Image systemName={icon} font={12} foregroundStyle={color} />
      </VStack>
      <VStack alignment="leading" spacing={0}>
        <Text font={11} foregroundStyle="secondaryLabel" lineLimit={1}>{title}</Text>
        <Text font={13} fontWeight="semibold" foregroundStyle={valueColor} lineLimit={1} minScaleFactor={0.7}>{value}</Text>
      </VStack>
      <Spacer />
    </HStack>
  )
}

function MediumView({ view, state, now }: { view: WidgetState; state: DayState | null; now: number }) {
  if (view.kind === "setup") return <SetupView />
  const { icon, color } = statusIcon(view)
  const today = !!state && state.date === localDate(now)
  const signed = view.kind === "signed"

  let status: any
  if (view.kind === "signed") {
    status = (
      <VStack alignment="leading" spacing={0}>
        <Text font={13} fontWeight="semibold" foregroundStyle={GREEN}>今日已簽到</Text>
        <Days days={view.state.streak} size={34} />
      </VStack>
    )
  } else if (view.kind === "error") {
    status = (
      <VStack alignment="leading" spacing={2}>
        <Text font={15} fontWeight="semibold" foregroundStyle={RED}>無法簽到</Text>
        <Text font={11} foregroundStyle="secondaryLabel" lineLimit={2}>{view.message}</Text>
      </VStack>
    )
  } else {
    status = <Text font={22} fontWeight="bold" foregroundStyle={ORANGE}>尚未簽到</Text>
  }

  // 還沒簽到時用上次的數字（最長連續、星星）
  const stars = state ? `${state.stars} 顆${today && state.granted > 0 ? `（今天 +${state.granted}）` : ""}` : "—"
  const content = (
    <HStack alignment="top" spacing={12} frame={FILL}>
      <VStack alignment="leading" spacing={4} frame={{ width: 128, maxHeight: "infinity", alignment: "topLeading" }}>
        <Header icon={icon} color={color} />
        <Spacer />
        {status}
        <Spacer />
        {signed
          ? <HStack spacing={4}>
              <Image systemName="arrow.triangle.2.circlepath" font={11} foregroundStyle="secondaryLabel" />
              <Text font={12} foregroundStyle="secondaryLabel" lineLimit={1}>明天自動簽到</Text>
            </HStack>
          : <TapHint title={view.kind === "error" ? "點擊重試" : "點擊簽到"} />}
      </VStack>
      <Rectangle fill={DIVIDER} frame={{ width: 0.5 }} />
      <VStack alignment="leading" spacing={8} frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "leading" }}>
        <InfoRow icon="flame.fill" color={ORANGE} title="最長連續" value={state && state.longest ? `${state.longest} 天` : "—"} />
        <InfoRow icon="star.fill" color={GOLD} title="星星餘額" value={stars} />
        {today && state && state.pending > 0
          ? <InfoRow icon="gift.fill" color={RED} title="待領獎勵" value={`${state.pending} 項，開 MOZE 領取`} valueColor={RED} />
          : <InfoRow icon="gift.fill" color={BRAND} title="下次獎勵" value={today && state ? rewardText(state) : "—"} />}
      </VStack>
    </HStack>
  )
  return <Card intent={signed ? undefined : CheckInIntent(undefined)}>{content}</Card>
}

// ── 進入點 ──

function timeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([promise, new Promise<null>((resolve) => setTimeout(() => resolve(null), ms))])
}

async function main() {
  const configured = hasCredentials()
  const medium = Widget.family === "systemMedium" || Widget.family === "systemLarge" || Widget.family === "systemExtraLarge"
  let state = getState()
  if (configured) state = (await timeout(autoCheckIn(), 20_000)) ?? getState()
  const now = Date.now()
  const view = widgetStateOf(state, configured, now)

  Widget.present(medium ? <MediumView view={view} state={state} now={now} /> : <SmallView view={view} />, {
    reloadPolicy: { policy: "after", date: new Date(nextReload(state, configured, now)) },
  })
}

main()
