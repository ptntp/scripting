// f1.ts — 資料層：jolpica-f1 API、快取、賽程計算、格式化與對照表
// 資料來源：https://github.com/jolpica/jolpica-f1 （Ergast 相容 API）

// ─────────────────────────────────────────────
// 可調整設定
// ─────────────────────────────────────────────

const BASE = "https://api.jolpi.ca/ergast/f1"
// jolpica 要求自訂 User-Agent（App 名稱 + 版本）
const USER_AGENT = "ScriptingF1Widget/1.5 (Scripting iOS)"
const CACHE_PREFIX = "f1w:"

export const MIN = 60 * 1000
export const HOUR = 60 * MIN
const DAY = 24 * HOUR

// 各節次的預估長度（API 只給開始時間）
const SESSION_MINUTES: Record<SessionKey, number> = {
  fp1: 60,
  fp2: 60,
  fp3: 60,
  sq: 45,
  sprint: 60,
  quali: 60,
  race: 120,
}

// 正賽開始後多久內顯示「正賽結果」
const RESULT_WINDOW_FROM = 2 * HOUR
const RESULT_WINDOW_TO = 30 * HOUR

// ─────────────────────────────────────────────
// 型別
// ─────────────────────────────────────────────

export type SessionKey = "fp1" | "fp2" | "fp3" | "sq" | "sprint" | "quali" | "race"
export type Lang = "zh" | "en"

export interface Session {
  key: SessionKey
  start: number // epoch ms
  end: number
  hasTime: boolean // false = API 只給日期，時間待定
}

export interface Race {
  season: number
  round: number
  raceName: string
  circuitId: string
  circuitName: string
  locality: string
  country: string
  lat: number
  lng: number
  sessions: Session[] // 依開始時間排序，最後一節為正賽
  raceStart: number
}

export interface DriverRow {
  posText: string
  points: number
  code: string
  number: string // 車號（permanentNumber）
  givenName: string
  familyName: string
  teamId: string
  teamName: string
}

export interface TeamRow {
  posText: string
  points: number
  teamId: string
  teamName: string
}

export interface Standings<T> {
  season: number
  rows: T[]
}

export interface ResultRow {
  posText: string
  code: string
  familyName: string
  teamId: string
  teamName: string
  status: string
  time: string | null
}

export interface RaceResult {
  season: number
  round: number
  raceName: string
  country: string
  rows: ResultRow[]
}

export interface Loaded<T> {
  data: T
  fetchedAt: number
  stale: boolean // true = 網路失敗，使用舊快取
}

// ─────────────────────────────────────────────
// 網路與快取
// ─────────────────────────────────────────────

interface CacheEntry<T> {
  t: number
  v: T
}

async function getMRData(path: string): Promise<any> {
  const res = await fetch(`${BASE}/${path}`, {
    headers: {
      "User-Agent": USER_AGENT,
      Accept: "application/json",
    },
    timeout: 12,
    debugLabel: `jolpica ${path}`,
  })
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ${path}`)
  }
  const json = await res.json()
  if (!json || !json.MRData) throw new Error(`格式錯誤 ${path}`)
  return json.MRData
}

/**
 * 先看快取，過期才打 API；API 失敗時退回舊快取。
 * isFresh 讓呼叫端依資料內容決定是否需要更新。
 */
async function cached<T>(
  key: string,
  isFresh: (entry: CacheEntry<T>, now: number) => boolean,
  loader: () => Promise<T>,
): Promise<Loaded<T>> {
  const now = Date.now()
  const fullKey = CACHE_PREFIX + key
  let entry: CacheEntry<T> | null = null
  try {
    entry = Storage.get<CacheEntry<T>>(fullKey)
  } catch {
    entry = null
  }

  if (entry && isFresh(entry, now)) {
    return { data: entry.v, fetchedAt: entry.t, stale: false }
  }

  try {
    const v = await loader()
    try {
      Storage.set(fullKey, { t: now, v })
    } catch {
      // 寫入失敗不影響顯示
    }
    return { data: v, fetchedAt: now, stale: false }
  } catch (e) {
    if (entry) return { data: entry.v, fetchedAt: entry.t, stale: true }
    throw e
  }
}

const maxAge = (ms: number) => (entry: CacheEntry<unknown>, now: number) => now - entry.t < ms

export function clearCache(): number {
  let n = 0
  for (const k of Storage.keys()) {
    if (k.startsWith(CACHE_PREFIX)) {
      Storage.remove(k)
      n++
    }
  }
  return n
}

// ─────────────────────────────────────────────
// 解析
// ─────────────────────────────────────────────

function toMs(date?: string, time?: string): { ms: number; hasTime: boolean } | null {
  if (!date) return null
  const hasTime = !!time
  const t = time ? (time.endsWith("Z") ? time : time + "Z") : "12:00:00Z"
  const ms = Date.parse(`${date}T${t}`)
  return isNaN(ms) ? null : { ms, hasTime }
}

// jolpica 的欄位名稱 → 節次。衝刺排位有兩個名稱：2023 年叫 SprintShootout、2024 年起叫
// SprintQualifying（見 jolpica docs/ergast_differences.md）。兩個都對應到 sq，
// 同一場最多只會有其中一個，parseRace 的 seen 也會擋掉重複。
const SESSION_FIELDS: [string, SessionKey][] = [
  ["FirstPractice", "fp1"],
  ["SecondPractice", "fp2"],
  ["ThirdPractice", "fp3"],
  ["SprintQualifying", "sq"],
  ["SprintShootout", "sq"],
  ["Sprint", "sprint"],
  ["Qualifying", "quali"],
]

export function parseRace(r: any): Race | null {
  const raceTime = toMs(r.date, r.time)
  if (!raceTime) return null
  const sessions: Session[] = []
  const seen = new Set<SessionKey>()
  for (const [field, key] of SESSION_FIELDS) {
    const s = r[field]
    if (!s || seen.has(key)) continue
    const t = toMs(s.date, s.time)
    if (!t) continue
    seen.add(key)
    sessions.push({ key, start: t.ms, end: t.ms + SESSION_MINUTES[key] * MIN, hasTime: t.hasTime })
  }
  sessions.push({
    key: "race",
    start: raceTime.ms,
    end: raceTime.ms + SESSION_MINUTES.race * MIN,
    hasTime: raceTime.hasTime,
  })
  sessions.sort((a, b) => a.start - b.start)

  const loc = r.Circuit?.Location ?? {}
  return {
    season: Number(r.season),
    round: Number(r.round),
    raceName: String(r.raceName ?? ""),
    circuitId: String(r.Circuit?.circuitId ?? ""),
    circuitName: String(r.Circuit?.circuitName ?? ""),
    locality: String(loc.locality ?? ""),
    country: String(loc.country ?? ""),
    lat: Number(loc.lat),
    lng: Number(loc.long),
    sessions,
    raceStart: raceTime.ms,
  }
}

// ─────────────────────────────────────────────
// 官方時間備援
// ─────────────────────────────────────────────

// FIA 公布的各節開始時間（UTC）。jolpica 某一節只有日期、還沒有時間時才拿來補上；API 有時間一律以 API 為準
// （賽季中改時間，API 會跟著更新，這份表不會）。
// 2027：FIA 於 2026-12 公布；每一節都換算成賽道當地時間，和 motorsport.com、gpblog、RacingNews365 的報導核對過。
// 每列：[站次, 衝刺週末 1/0, FP1, FP2 或衝刺排位, FP3 或衝刺賽, 排位賽, 正賽]，時間為 UTC "MM-DD HH:MM"
const OFFICIAL_TIMES: Record<number, [number, number, string, string, string, string, string][]> = {
  2027: [
    [1, 1, "03-12 11:30", "03-12 15:30", "03-13 12:00", "03-13 16:00", "03-14 15:00"], // 巴林
    [2, 0, "03-19 13:30", "03-19 17:00", "03-20 13:30", "03-20 17:00", "03-21 18:00"], // 沙烏地阿拉伯
    [3, 1, "04-02 01:30", "04-02 05:30", "04-03 01:00", "04-03 05:00", "04-04 05:00"], // 澳洲
    [4, 1, "04-09 02:30", "04-09 06:30", "04-10 02:00", "04-10 06:00", "04-11 06:00"], // 日本
    [5, 0, "04-16 05:30", "04-16 09:00", "04-17 04:30", "04-17 08:00", "04-18 07:00"], // 中國
    [6, 0, "04-30 17:30", "04-30 21:00", "05-01 16:30", "05-01 20:00", "05-02 20:00"], // 邁阿密
    [7, 1, "05-21 16:30", "05-21 20:30", "05-22 16:00", "05-22 20:00", "05-23 19:00"], // 加拿大
    [8, 1, "06-04 10:30", "06-04 14:30", "06-05 10:00", "06-05 14:00", "06-06 13:00"], // 摩納哥
    [9, 0, "06-18 12:30", "06-18 16:00", "06-19 11:30", "06-19 15:00", "06-20 14:00"], // 葡萄牙
    [10, 1, "07-02 11:30", "07-02 15:30", "07-03 11:00", "07-03 15:00", "07-04 14:00"], // 英國
    [11, 0, "07-09 11:30", "07-09 15:00", "07-10 10:30", "07-10 14:00", "07-11 13:00"], // 奧地利
    [12, 0, "07-23 11:30", "07-23 15:00", "07-24 10:30", "07-24 14:00", "07-25 13:00"], // 比利時
    [13, 0, "07-30 11:30", "07-30 15:00", "07-31 10:30", "07-31 14:00", "08-01 13:00"], // 匈牙利
    [14, 1, "09-03 10:30", "09-03 14:30", "09-04 10:00", "09-04 14:00", "09-05 13:00"], // 義大利
    [15, 0, "09-10 11:30", "09-10 15:00", "09-11 10:30", "09-11 14:00", "09-12 13:00"], // 西班牙（馬德里）
    [16, 0, "09-24 08:30", "09-24 12:00", "09-25 08:30", "09-25 12:00", "09-26 11:00"], // 亞塞拜然
    [17, 0, "10-01 10:30", "10-01 14:00", "10-02 09:30", "10-02 13:00", "10-03 12:00"], // 土耳其
    [18, 0, "10-08 09:30", "10-08 13:00", "10-09 09:30", "10-09 13:00", "10-10 12:00"], // 新加坡
    [19, 0, "10-22 17:30", "10-22 21:00", "10-23 17:30", "10-23 21:00", "10-24 20:00"], // 美國
    [20, 0, "10-29 17:30", "10-29 21:00", "10-30 17:30", "10-30 21:00", "10-31 20:00"], // 墨西哥城
    [21, 1, "11-05 14:30", "11-05 18:30", "11-06 14:00", "11-06 18:00", "11-07 17:00"], // 聖保羅
    [22, 0, "11-19 00:30", "11-19 04:00", "11-20 00:30", "11-20 04:00", "11-21 04:00"], // 拉斯維加斯（當地週六晚上）
    [23, 1, "12-03 13:30", "12-03 17:30", "12-04 14:00", "12-04 18:00", "12-05 16:00"], // 卡達
    [24, 1, "12-10 09:30", "12-10 13:30", "12-11 10:00", "12-11 14:00", "12-12 13:00"], // 阿布達比
  ],
}

/**
 * 用官方時間補上 API 時間待定的節次。只在站次相同、且正賽日期相差不到 1.5 天時採用，
 * 避免賽程異動（取消、改期造成站次重排）後補錯站；週末賽制不同的節次（例如 API 是 FP2、表是衝刺排位）不動。
 */
export function withOfficialTimes(race: Race): Race {
  const row = OFFICIAL_TIMES[race.season]?.find(r => r[0] === race.round)
  if (!row || race.sessions.every(s => s.hasTime)) return race
  const [, sprint, ...times] = row
  const keys: SessionKey[] = sprint ? ["fp1", "sq", "sprint", "quali", "race"] : ["fp1", "fp2", "fp3", "quali", "race"]
  const at = (mmddhhmm: string) => Date.parse(`${race.season}-${mmddhhmm.replace(" ", "T")}:00Z`)
  if (Math.abs(at(times[4]) - race.raceStart) > 36 * HOUR) return race
  const sessions = race.sessions
    .map(s => {
      const i = keys.indexOf(s.key)
      if (s.hasTime || i < 0) return s
      const start = at(times[i])
      return { ...s, start, end: start + SESSION_MINUTES[s.key] * MIN, hasTime: true }
    })
    .sort((a, b) => a.start - b.start)
  return { ...race, sessions, raceStart: sessions.find(s => s.key === "race")?.start ?? race.raceStart }
}

function lastConstructor(list: any[] | undefined): { id: string; name: string } {
  const c = list && list.length ? list[list.length - 1] : null
  return { id: String(c?.constructorId ?? ""), name: String(c?.name ?? "") }
}

// ─────────────────────────────────────────────
// 讀取 API（含快取）
// ─────────────────────────────────────────────

export async function loadSchedule(season: "current" | number): Promise<Loaded<Race[]>> {
  const l = await cached<Race[]>(`schedule:${season}`, maxAge(12 * HOUR), async () => {
    const mr = await getMRData(`${season}.json?limit=50`)
    const races: any[] = mr.RaceTable?.Races ?? []
    return races.map(parseRace).filter((r): r is Race => r !== null)
  })
  // 快取存的是 API 原樣；每次讀出時才補官方時間，API 之後補上時間就自動改用 API
  return { ...l, data: l.data.map(withOfficialTimes) }
}

export function loadDriverStandings(ttlMs: number): Promise<Loaded<Standings<DriverRow>>> {
  return cached<Standings<DriverRow>>("drivers", maxAge(ttlMs), async () => {
    const mr = await getMRData("current/driverstandings.json?limit=40")
    const list = mr.StandingsTable?.StandingsLists?.[0]
    const rows: DriverRow[] = (list?.DriverStandings ?? []).map((d: any, i: number) => {
      const team = lastConstructor(d.Constructors)
      return {
        posText: String(d.positionText ?? d.position ?? i + 1),
        points: Number(d.points ?? 0),
        code: String(d.Driver?.code ?? ""),
        number: String(d.Driver?.permanentNumber ?? ""),
        givenName: String(d.Driver?.givenName ?? ""),
        familyName: String(d.Driver?.familyName ?? ""),
        teamId: team.id,
        teamName: team.name,
      }
    })
    return { season: Number(list?.season ?? mr.StandingsTable?.season ?? 0), rows }
  })
}

export function loadTeamStandings(ttlMs: number): Promise<Loaded<Standings<TeamRow>>> {
  return cached<Standings<TeamRow>>("teams", maxAge(ttlMs), async () => {
    const mr = await getMRData("current/constructorstandings.json?limit=30")
    const list = mr.StandingsTable?.StandingsLists?.[0]
    const rows: TeamRow[] = (list?.ConstructorStandings ?? []).map((c: any, i: number) => ({
      posText: String(c.positionText ?? c.position ?? i + 1),
      points: Number(c.points ?? 0),
      teamId: String(c.Constructor?.constructorId ?? ""),
      teamName: String(c.Constructor?.name ?? ""),
    }))
    return { season: Number(list?.season ?? mr.StandingsTable?.season ?? 0), rows }
  })
}

/** 讀取最近一場正賽結果；expected 為預期的 season/round，未出爐前每 10 分鐘重試 */
export function loadLastResult(expected: { season: number; round: number }): Promise<Loaded<RaceResult | null>> {
  // 同一站且已有名次才算出爐；空 Results 和上一站結果都走 10 分鐘重試
  const matches = (v: RaceResult | null) =>
    !!v && v.season === expected.season && v.round === expected.round && v.rows.length > 0
  return cached<RaceResult | null>(
    "lastResult",
    (entry, now) => (matches(entry.v) ? now - entry.t < 12 * HOUR : now - entry.t < 10 * MIN),
    async () => {
      const mr = await getMRData("current/last/results.json?limit=30")
      const race = mr.RaceTable?.Races?.[0]
      if (!race) return null
      const rows: ResultRow[] = (race.Results ?? []).map((r: any, i: number) => ({
        posText: String(r.positionText ?? r.position ?? i + 1),
        code: String(r.Driver?.code ?? ""),
        familyName: String(r.Driver?.familyName ?? ""),
        teamId: String(r.Constructor?.constructorId ?? ""),
        teamName: String(r.Constructor?.name ?? ""),
        status: String(r.status ?? ""),
        time: r.Time?.time ? String(r.Time.time) : null,
      }))
      return {
        season: Number(race.season),
        round: Number(race.round),
        raceName: String(race.raceName ?? ""),
        country: String(race.Circuit?.Location?.country ?? ""),
        rows,
      }
    },
  )
}

// ─────────────────────────────────────────────
// 天氣（Open-Meteo，免金鑰，資料授權 CC BY 4.0）
// ─────────────────────────────────────────────

const WEATHER_BASE = "https://api.open-meteo.com/v1/forecast"
// Open-Meteo 最多提供 16 天預報，保守抓 15 天
const WEATHER_HORIZON = 15 * DAY

export interface SessionWeather {
  key: SessionKey
  temp: number // °C
  code: number // WMO weather code
  pop: number | null // 降雨機率 %
  isDay: boolean
}

export interface Weather {
  season: number
  round: number
  sessions: SessionWeather[]
}

/** 這場比賽目前能不能查到預報（座標有效且在 15 天內） */
export function weatherInRange(race: Race, now: number): boolean {
  return isFinite(race.lat) && isFinite(race.lng) && race.raceStart - now <= WEATHER_HORIZON
}

const isoDate = (ms: number) => new Date(ms).toISOString().slice(0, 10)

/** 取得每一節開始～結束中間時段的逐時預報 */
export function loadWeather(race: Race, ttlMs: number): Promise<Loaded<Weather>> {
  const key = `weather:${race.season}-${race.round}`
  return cached<Weather>(key, maxAge(ttlMs), async () => {
    const now = Date.now()
    const start = isoDate(Math.max(race.sessions[0].start, now - 2 * DAY))
    const end = isoDate(Math.min(race.raceStart, now + WEATHER_HORIZON))
    if (start > end) throw new Error("超出預報範圍")
    const url =
      `${WEATHER_BASE}?latitude=${race.lat}&longitude=${race.lng}` +
      `&hourly=temperature_2m,precipitation_probability,weather_code,is_day` +
      `&timeformat=unixtime&timezone=GMT&start_date=${start}&end_date=${end}`
    const res = await fetch(url, { headers: { "User-Agent": USER_AGENT }, timeout: 12, debugLabel: "open-meteo" })
    if (!res.ok) throw new Error(`HTTP ${res.status} open-meteo`)
    const json = await res.json()
    const h = json?.hourly
    const times: number[] = h?.time ?? []
    if (!times.length) throw new Error("沒有預報資料")

    const sessions: SessionWeather[] = []
    for (const s of race.sessions) {
      if (!s.hasTime) continue // 時間待定的節次查不準，不顯示天氣
      const mid = (s.start + s.end) / 2 / 1000
      let best = -1
      let bestDiff = Infinity
      for (let i = 0; i < times.length; i++) {
        const diff = Math.abs(times[i] - mid)
        if (diff < bestDiff) {
          bestDiff = diff
          best = i
        }
      }
      const temp = h.temperature_2m?.[best]
      const code = h.weather_code?.[best]
      if (best < 0 || bestDiff > 90 * 60 || temp == null || code == null) continue
      const pop = h.precipitation_probability?.[best]
      sessions.push({
        key: s.key,
        temp: Number(temp),
        code: Number(code),
        pop: pop == null ? null : Number(pop),
        isDay: h.is_day?.[best] !== 0,
      })
    }
    // 清掉其他比賽的舊天氣快取
    for (const k of Storage.keys()) {
      if (k.startsWith(CACHE_PREFIX + "weather:") && k !== CACHE_PREFIX + key) Storage.remove(k)
    }
    return { season: race.season, round: race.round, sessions }
  })
}

/** WMO 天氣代碼 → SF Symbol */
export function weatherSymbol(code: number, isDay: boolean): string {
  if (code === 0) return isDay ? "sun.max.fill" : "moon.stars.fill"
  if (code === 1 || code === 2) return isDay ? "cloud.sun.fill" : "cloud.moon.fill"
  if (code === 3) return "cloud.fill"
  if (code === 45 || code === 48) return "cloud.fog.fill"
  if (code >= 51 && code <= 57) return "cloud.drizzle.fill"
  if (code === 66 || code === 67) return "cloud.sleet.fill"
  if (code === 65 || code === 82) return "cloud.heavyrain.fill"
  if ((code >= 61 && code <= 64) || code === 80 || code === 81) return "cloud.rain.fill"
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "cloud.snow.fill"
  if (code >= 95) return "cloud.bolt.rain.fill"
  return "cloud.fill"
}

// ─────────────────────────────────────────────
// 賽程狀態
// ─────────────────────────────────────────────

/** 節次的有效結束時間；時間待定時以該 UTC 日期結束為準，不把暫代的 UTC 中午當成真實開跑時間 */
export function sessionEnd(se: Session): number {
  return se.hasTime ? se.end : (Math.floor(se.start / DAY) + 1) * DAY
}

/**
 * 節次在所屬比賽中的截止時間（用來決定「下一節」與是否已過）：
 * - 已知時間：預估結束時間
 * - 時間待定：該 UTC 日期結束；但若同一天、排在它之後的已知時間節次已經開跑，就提早到那一刻，
 *   避免待定節次遮住正在進行或接下來的節次
 */
export function sessionCutoff(race: Race, se: Session): number {
  let cutoff = sessionEnd(se)
  if (se.hasTime) return cutoff
  for (const s of race.sessions) {
    if (s.hasTime && s.start > se.start && s.start < cutoff) cutoff = s.start
  }
  return cutoff
}

/** 節次是否進行中；時間待定的節次一律不算 */
export function isSessionLive(se: Session, now: number): boolean {
  return se.hasTime && se.start <= now && now < sessionEnd(se)
}

/** 正賽已確定開跑時間且已開跑 */
function raceStarted(r: Race, now: number): boolean {
  const rs = r.sessions.find(s => s.key === "race")
  return !!rs && rs.hasTime && r.raceStart <= now
}

/** 本季所有正賽都已確定時間且結束；空賽程或仍有時間待定的正賽都不算季末 */
export function isSeasonOver(races: Race[], now: number): boolean {
  return (
    races.length > 0 &&
    races.every(r => {
      const rs = r.sessions.find(s => s.key === "race")
      return !!rs && rs.hasTime && sessionEnd(rs) <= now
    })
  )
}

export interface WeekendState {
  race: Race | null // 本週末或下一場比賽
  next: Session | null // 下一個（或正在進行的）節次
  live: boolean // next 是否進行中
  weekend: boolean // 是否已進入比賽週末（第一節前 12 小時起）
  lastRace: Race | null // 最近一場已開跑的正賽
  showResult: boolean // 是否在「顯示正賽結果」時間窗內
}

export function computeState(races: Race[], now: number): WeekendState {
  const sorted = [...races].sort((a, b) => a.raceStart - b.raceStart)
  const race = sorted.find(r => r.sessions.some(s => sessionCutoff(r, s) > now)) ?? null
  const next = race ? race.sessions.find(s => sessionCutoff(race, s) > now) ?? null : null
  const live = !!next && isSessionLive(next, now)
  const weekend = !!race && now >= race.sessions[0].start - 12 * HOUR

  // 時間待定的正賽不算開跑，也不會觸發「正賽結果」
  let lastRace: Race | null = null
  for (const r of sorted) if (raceStarted(r, now)) lastRace = r
  const sinceLast = lastRace ? now - lastRace.raceStart : Infinity
  const showResult = sinceLast >= RESULT_WINDOW_FROM && sinceLast <= RESULT_WINDOW_TO

  return { race, next, live, weekend, lastRace, showResult }
}

/** 下次請 iOS 重新整理 Widget 的時間 */
export function nextReloadDate(state: WeekendState, now: number, awaitingResult: boolean): Date {
  const busy = state.weekend || state.live || awaitingResult
  const candidates: number[] = [now + (busy ? 15 * MIN : 60 * MIN)]

  if (state.race) {
    for (const s of state.race.sessions) {
      // 時間待定的節次只在有效截止時重新整理，不為暫代的中午排程
      if (s.hasTime) candidates.push(s.start, s.end, s.start - 24 * HOUR)
      else candidates.push(sessionCutoff(state.race, s))
    }
  }
  if (state.lastRace) {
    candidates.push(state.lastRace.raceStart + RESULT_WINDOW_FROM, state.lastRace.raceStart + RESULT_WINDOW_TO)
  }
  // 本地午夜（「今天/明天」、剩餘天數會變）
  const midnight = new Date(now)
  midnight.setHours(24, 0, 5, 0)
  candidates.push(midnight.getTime())

  const earliest = now + 3 * MIN
  const target = Math.min(...candidates.filter(t => t > now + 30 * 1000))
  return new Date(Math.max(target + 5 * 1000, earliest))
}

/** 節次全部結束 */
export function raceFinished(race: Race, now: number): boolean {
  return race.sessions.every(s => sessionCutoff(race, s) <= now)
}

/** 翻看其他站時的畫面狀態：下一節（全部結束就停在正賽）；正賽結果等其他欄位沿用本站 */
export function stateForRace(race: Race, base: WeekendState, now: number): WeekendState {
  const next = race.sessions.find(s => sessionCutoff(race, s) > now) ?? race.sessions[race.sessions.length - 1]
  const upcoming = sessionCutoff(race, next) > now
  return { ...base, race, next, live: isSessionLive(next, now), weekend: upcoming && now >= race.sessions[0].start - 12 * HOUR }
}

// ─────────────────────────────────────────────
// 翻看其他站（中、大尺寸的按鈕）
// ─────────────────────────────────────────────

const PICK_KEY = CACHE_PREFIX + "pick"
/** 翻看其他站的狀態保留 1 小時，之後自動回到本站 */
export const PICK_TTL = HOUR

export interface Pick {
  season: number
  round: number
  at: number // 最後一次按鈕的時間
}
export type BrowseDir = "prev" | "next" | "now"

export function readPick(now: number): Pick | null {
  try {
    const p = Storage.get<Pick>(PICK_KEY)
    return p && now - p.at < PICK_TTL ? p : null
  } catch {
    return null
  }
}

function writePick(p: Pick | null) {
  try {
    if (p) Storage.set(PICK_KEY, p)
    else Storage.remove(PICK_KEY)
  } catch {
    // 寫不進去就維持原狀
  }
}

export interface BrowseView {
  races: Race[] // 依正賽時間排序
  index: number // 目前顯示第幾站；季末沒有下一站時等於 races.length（在最後一站之後）
  home: number // 本站（下一場比賽）的位置，規則同上
  picked: Race | null // 正在翻看、且不是本站的比賽
}

export function browseView(races: Race[], now: number, pick: Pick | null): BrowseView {
  const sorted = [...races].sort((a, b) => a.raceStart - b.raceStart)
  const homeRace = computeState(sorted, now).race
  const home = homeRace ? sorted.indexOf(homeRace) : sorted.length
  const p = pick ? sorted.findIndex(r => r.season === pick.season && r.round === pick.round) : -1
  return { races: sorted, index: p >= 0 ? p : home, home, picked: p >= 0 && p !== home ? sorted[p] : null }
}

/** 按一下之後要顯示哪一站；回到本站時傳回 null（清除），到頭了就維持原樣 */
export function browseTarget(races: Race[], now: number, pick: Pick | null, dir: BrowseDir): Pick | null {
  if (dir === "now") return null
  const v = browseView(races, now, pick)
  const j = v.index + (dir === "prev" ? -1 : 1)
  if (j < 0 || j >= v.races.length) return v.picked ? pick : null
  return j === v.home ? null : { season: v.races[j].season, round: v.races[j].round, at: now }
}

/** 可翻看的比賽：本季；本季已結束時加上下一季 */
export async function browsableRaces(now: number): Promise<Race[]> {
  const cur = (await loadSchedule("current")).data
  if (!cur.length || !isSeasonOver(cur, now)) return cur
  try {
    return cur.concat((await loadSchedule(cur[0].season + 1)).data)
  } catch {
    return cur
  }
}

/** 按鈕動作（在 app_intents 環境執行）：讀快取賽程 → 算出要顯示的站 → 記下來 */
export async function browse(dir: BrowseDir): Promise<void> {
  const now = Date.now()
  const races = dir === "now" ? [] : await browsableRaces(now)
  writePick(browseTarget(races, now, readPick(now), dir))
}

// ─────────────────────────────────────────────
// 文字與格式
// ─────────────────────────────────────────────

const STRINGS = {
  zh: {
    next: "下一節",
    live: "進行中",
    drivers: "車手積分",
    teams: "車隊積分",
    schedule: "比賽週末",
    result: "正賽結果",
    roundShort: (n: number) => `R${n}`,
    seasonOver: "賽季已結束",
    champion: "年度冠軍",
    noData: "無法載入 F1 資料",
    noDataHint: "請檢查網路連線，稍後會自動重試",
    stale: "離線資料",
    updated: "更新",
    today: "今天",
    tomorrow: "明天",
    pts: "分",
    daysUnit: "天",
    noStandings: "暫無排名資料",
    noSchedule: "賽程暫時無法載入",
    unavailable: "無資料",
    nextSeason: (y: number) => `${y} 賽季`,
    weatherSoon: "天氣預報將於賽前 15 天提供",
    tbc: "待定",
    finished: "已結束",
    inDays: (n: number) => (n <= 0 ? "今天" : `${n} 天後`),
    week: ["週日", "週一", "週二", "週三", "週四", "週五", "週六"],
  },
  en: {
    next: "Next",
    live: "LIVE",
    drivers: "Drivers",
    teams: "Constructors",
    schedule: "Race weekend",
    result: "Race result",
    roundShort: (n: number) => `R${n}`,
    seasonOver: "Season finished",
    champion: "Champion",
    noData: "Unable to load F1 data",
    noDataHint: "Check your connection. Will retry automatically.",
    stale: "Offline",
    updated: "Updated",
    today: "Today",
    tomorrow: "Tmrw",
    pts: "pts",
    daysUnit: "days",
    noStandings: "No ranking data available",
    noSchedule: "Schedule unavailable",
    unavailable: "No data",
    nextSeason: (y: number) => `${y} season`,
    weatherSoon: "Forecast available 15 days before the race",
    tbc: "TBC",
    finished: "Finished",
    inDays: (n: number) => (n <= 0 ? "Today" : `in ${n} ${n === 1 ? "day" : "days"}`),
    week: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
  },
}

export type Strings = typeof STRINGS.zh
export const t = (lang: Lang): Strings => STRINGS[lang]

const SESSION_LABELS: Record<Lang, Record<SessionKey, { full: string; short: string }>> = {
  zh: {
    fp1: { full: "FP1", short: "FP1" },
    fp2: { full: "FP2", short: "FP2" },
    fp3: { full: "FP3", short: "FP3" },
    sq: { full: "衝刺排位", short: "SQ" },
    sprint: { full: "衝刺賽", short: "衝刺" },
    quali: { full: "排位賽", short: "排位" },
    race: { full: "正賽", short: "正賽" },
  },
  en: {
    fp1: { full: "Practice 1", short: "FP1" },
    fp2: { full: "Practice 2", short: "FP2" },
    fp3: { full: "Practice 3", short: "FP3" },
    sq: { full: "Sprint Quali", short: "SQ" },
    sprint: { full: "Sprint", short: "Sprint" },
    quali: { full: "Qualifying", short: "Quali" },
    race: { full: "Race", short: "Race" },
  },
}

export const sessionLabel = (key: SessionKey, lang: Lang, short = false) =>
  short ? SESSION_LABELS[lang][key].short : SESSION_LABELS[lang][key].full

const pad2 = (n: number) => (n < 10 ? "0" + n : String(n))

export function fmtTime(ms: number): string {
  const d = new Date(ms)
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

function fmtDate(ms: number): string {
  const d = new Date(ms)
  return `${d.getMonth() + 1}/${d.getDate()}`
}

/** 本地日期相差幾天（0 = 今天） */
export function dayDiff(ms: number, now: number): number {
  const a = new Date(now)
  a.setHours(0, 0, 0, 0)
  const b = new Date(ms)
  b.setHours(0, 0, 0, 0)
  return Math.round((b.getTime() - a.getTime()) / DAY)
}

/** 「今天」「明天」或「週六」 */
export function fmtDay(ms: number, lang: Lang, now: number): string {
  const diff = dayDiff(ms, now)
  if (diff === 0) return t(lang).today
  if (diff === 1) return t(lang).tomorrow
  return t(lang).week[new Date(ms).getDay()]
}

/** 節次開始時間「02:00」；API 只給日期時顯示「待定」 */
export function fmtSessionTime(se: Session, lang: Lang): string {
  return se.hasTime ? fmtTime(se.start) : t(lang).tbc
}

/** 「週六 11/8 02:00」，今天/明天時省略日期 */
export function fmtWhen(se: Session, lang: Lang, now: number, withDate = true): string {
  const diff = dayDiff(se.start, now)
  const day = fmtDay(se.start, lang, now)
  const time = fmtSessionTime(se, lang)
  if (diff === 0 || diff === 1 || !withDate) return `${day} ${time}`
  return `${day} ${fmtDate(se.start)} ${time}`
}

export function fmtRange(race: Race): string {
  const a = fmtDate(race.sessions[0].start)
  const b = fmtDate(race.raceStart)
  return a === b ? a : `${a} – ${b}`
}

export function fmtPoints(p: number): string {
  return Number.isInteger(p) ? String(p) : p.toFixed(1)
}

// ─────────────────────────────────────────────
// 對照表：大獎賽中文名、國旗、車隊
// ─────────────────────────────────────────────

const GP_ZH: Record<string, string> = {
  "Australian Grand Prix": "澳洲",
  "Chinese Grand Prix": "中國",
  "Japanese Grand Prix": "日本",
  "Bahrain Grand Prix": "巴林",
  "Saudi Arabian Grand Prix": "沙烏地阿拉伯",
  "Miami Grand Prix": "邁阿密",
  "Emilia Romagna Grand Prix": "艾米利亞-羅馬涅",
  "Canadian Grand Prix": "加拿大",
  "Monaco Grand Prix": "摩納哥",
  "Spanish Grand Prix": "西班牙",
  "Barcelona Grand Prix": "巴塞隆納",
  "Barcelona-Catalunya Grand Prix": "巴塞隆納",
  "Austrian Grand Prix": "奧地利",
  "British Grand Prix": "英國",
  "Belgian Grand Prix": "比利時",
  "Hungarian Grand Prix": "匈牙利",
  "Dutch Grand Prix": "荷蘭",
  "Italian Grand Prix": "義大利",
  "Madrid Grand Prix": "馬德里",
  "Azerbaijan Grand Prix": "亞塞拜然",
  "Singapore Grand Prix": "新加坡",
  "United States Grand Prix": "美國",
  "Mexico City Grand Prix": "墨西哥城",
  "Mexican Grand Prix": "墨西哥",
  "São Paulo Grand Prix": "聖保羅",
  "Sao Paulo Grand Prix": "聖保羅",
  "Brazilian Grand Prix": "巴西",
  "Las Vegas Grand Prix": "拉斯維加斯",
  "Qatar Grand Prix": "卡達",
  "Abu Dhabi Grand Prix": "阿布達比",
  "Portuguese Grand Prix": "葡萄牙",
  "Turkish Grand Prix": "土耳其",
}

/** 完整名稱：「聖保羅大獎賽」/ "São Paulo Grand Prix" */
export function gpName(raceName: string, lang: Lang): string {
  if (lang === "zh" && GP_ZH[raceName]) return GP_ZH[raceName] + "大獎賽"
  return raceName
}

/** 短名稱：「聖保羅」/ "São Paulo" */
export function gpShort(raceName: string, lang: Lang): string {
  if (lang === "zh" && GP_ZH[raceName]) return GP_ZH[raceName]
  return raceName.replace(/\s*Grand Prix$/i, "")
}

const FLAGS: Record<string, string> = {
  Australia: "🇦🇺",
  China: "🇨🇳",
  Japan: "🇯🇵",
  Bahrain: "🇧🇭",
  "Saudi Arabia": "🇸🇦",
  USA: "🇺🇸",
  "United States": "🇺🇸",
  Italy: "🇮🇹",
  Canada: "🇨🇦",
  Monaco: "🇲🇨",
  Spain: "🇪🇸",
  Austria: "🇦🇹",
  UK: "🇬🇧",
  "United Kingdom": "🇬🇧",
  Belgium: "🇧🇪",
  Hungary: "🇭🇺",
  Netherlands: "🇳🇱",
  Azerbaijan: "🇦🇿",
  Singapore: "🇸🇬",
  Mexico: "🇲🇽",
  Brazil: "🇧🇷",
  Qatar: "🇶🇦",
  UAE: "🇦🇪",
  "United Arab Emirates": "🇦🇪",
  Portugal: "🇵🇹",
  Turkey: "🇹🇷",
  France: "🇫🇷",
  Germany: "🇩🇪",
}

export const flag = (country: string) => FLAGS[country] ?? "🏁"

// 賽道所在城市（台灣常用譯名）；英文或表裡沒有時用 API 的 locality
const CITY_ZH: Record<string, string> = {
  albert_park: "墨爾本",
  shanghai: "上海",
  suzuka: "鈴鹿",
  bahrain: "薩基爾",
  jeddah: "吉達",
  miami: "邁阿密",
  imola: "伊莫拉",
  villeneuve: "蒙特婁",
  monaco: "蒙地卡羅",
  catalunya: "巴塞隆納",
  madring: "馬德里",
  red_bull_ring: "史匹柏格",
  silverstone: "銀石",
  spa: "斯帕",
  hungaroring: "布達佩斯",
  zandvoort: "贊德沃特",
  monza: "蒙札",
  baku: "巴庫",
  marina_bay: "濱海灣",
  americas: "奧斯汀",
  rodriguez: "墨西哥城",
  interlagos: "聖保羅",
  vegas: "拉斯維加斯",
  losail: "路賽爾",
  yas_marina: "亞斯碼頭",
  portimao: "波爾蒂芒",
  istanbul: "伊斯坦堡",
  sepang: "雪邦",
}

export function cityName(race: Race, lang: Lang): string {
  return (lang === "zh" && CITY_ZH[race.circuitId]) || race.locality
}

// 車隊色：取自 FastF1（MIT License）plotting/constants.json 的 2026 "official" 色。
// 依車隊名稱關鍵字比對（同 FastF1 做法；車隊改名時 constructorId 可能沿用舊值，名稱較可靠），比不到再用 ID。
export type TeamColor = string | { light: string; dark: string }
const TEAM_COLORS: [string, TeamColor][] = [
  ["racing bulls", "#6692FF"],
  ["rb f1", "#6692FF"],
  ["red bull", "#3671C6"],
  ["mercedes", "#27F4D2"],
  ["ferrari", "#E80020"],
  ["mclaren", "#FF8000"],
  ["aston martin", "#229971"],
  ["alpine", "#0093CC"],
  ["williams", "#64C4FF"],
  ["haas", "#B6BABD"],
  ["audi", "#FF2D00"],
  ["sauber", "#52E252"],
  // 官方色 #444444 在深色背景看不到，深色模式改用淺灰
  ["cadillac", { light: "#444444", dark: "#B4B4B8" }],
]
const TEAM_ID_ALIAS: Record<string, string> = {
  red_bull: "red bull",
  aston_martin: "aston martin",
  rb: "racing bulls",
  racing_bulls: "racing bulls",
  kick_sauber: "sauber",
}

export function teamColor(id: string, name = ""): TeamColor {
  const n = name.toLowerCase()
  const byName = n ? TEAM_COLORS.find(([kw]) => n.includes(kw)) : undefined
  if (byName) return byName[1]
  const key = TEAM_ID_ALIAS[id] ?? id
  return TEAM_COLORS.find(([kw]) => kw === key)?.[1] ?? "#8E8E93"
}

// 窄欄用的更短名稱（參考 FastF1 constants.json 的 short_name）
// Mercedes 在中尺寸右欄（隊名最多約 57.5pt）需要約 61pt，會被縮小並貼近積分，所以也用短名
const TEAM_NARROW: Record<string, string> = {
  "Racing Bulls": "RB",
  "Aston Martin": "Aston",
  Mercedes: "Merc",
}

export function teamShort(id: string, name: string, narrow = false): string {
  let n = name.replace(/\s*F1 Team$/i, "").trim()
  if (n === "RB") n = "Racing Bulls"
  if (!n) n = id.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase())
  return narrow ? TEAM_NARROW[n] ?? n : n
}

export function driverCode(code: string, familyName: string): string {
  if (code) return code
  return familyName.replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase()
}

// ─────────────────────────────────────────────
// Widget 參數
// ─────────────────────────────────────────────

export type Mode = "auto" | "drivers" | "teams" | "schedule"

export interface Config {
  mode: Mode
  lang: Lang
}

/**
 * 支援兩種寫法：
 *   1. 關鍵字（空白或逗號分隔）："teams"、"schedule en"、"車隊"
 *   2. JSON：{"mode":"teams","lang":"en"}
 */
export function parseConfig(raw: string | null | undefined): Config {
  const cfg: Config = { mode: "auto", lang: "zh" }
  const text = (raw ?? "").trim()
  if (!text) return cfg

  let tokens: string[] = []
  if (text.startsWith("{")) {
    try {
      const obj = JSON.parse(text)
      tokens = [obj.mode, obj.lang].filter(Boolean).map(String)
    } catch {
      // 格式錯誤就用預設值
    }
  } else {
    tokens = text.replace(/^"|"$/g, "").split(/[\s,;，、]+/)
  }

  for (const word of tokens) {
    const tok = word.toLowerCase()
    if (["drivers", "driver", "車手"].includes(tok)) cfg.mode = "drivers"
    else if (["teams", "team", "constructors", "車隊"].includes(tok)) cfg.mode = "teams"
    else if (["schedule", "賽程"].includes(tok)) cfg.mode = "schedule"
    else if (["auto", "自動"].includes(tok)) cfg.mode = "auto"
    else if (["en", "english"].includes(tok)) cfg.lang = "en"
    else if (["zh", "中文", "tw", "zh-tw"].includes(tok)) cfg.lang = "zh"
  }
  return cfg
}
