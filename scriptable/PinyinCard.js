// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: teal; icon-glyph: language;

/*
 * 注音／漢語拼音 對照 — Scriptable 桌面小工具
 *
 * 第 1 頁：韻母＋結合韻母
 * 第 2 頁：聲母＋鍵盤輸入 nv／lv（＋拼讀範例）
 *
 * 需求：Scriptable 1.8.3 以上。特大（4×6）尺寸需要 iOS 27；
 *       「大」尺寸也能顯示，只是字會比較小。
 *
 * 換頁：點右上角的〈 〉。長按小工具 → 編輯小工具，
 *       把 When Interacting 設成 Run Script，按鈕才會作用。
 * 固定頁：在小工具的 Parameter 填 1 或 2，就固定顯示那一頁、不顯示按鈕
 *       （可以各放一個，再疊成智慧型堆疊上下滑動）。
 */

/* ───────── 設定 ───────── */
const THEME = "teal";               // "teal" 深色青綠｜"paper" 淺色（PDF 小卡配色）｜"auto" 跟隨系統深淺色
const SHOW_EXAMPLES = true;         // 第 2 頁是否顯示「拼讀範例」
const TAP_ANYWHERE_TO_FLIP = false; // true：點小工具任何位置都換到下一頁
const FONT_SCALE = 1.0;             // 整體大小微調，例如 1.05 = 放大 5%
const ZHUYIN_FONT = "";             // 注音字體，留空 = 系統字體；例："PingFangTC-Semibold"
const PINYIN_FONT = "";             // 拼音字體，留空 = 系統粗體；例："AvenirNext-Bold"

/* ───────── 內容 ───────── */
// 韻母：[注音, 拼音]
const FINALS = [
  [["ㄚ", "a"], ["ㄛ", "o"], ["ㄜ", "e"], ["ㄝ", "e"]],
  [["ㄞ", "ai"], ["ㄟ", "ei"], ["ㄠ", "ao"], ["ㄡ", "ou"]],
  [["ㄢ", "an"], ["ㄣ", "en"], ["ㄤ", "ang"], ["ㄥ", "eng"]],
  [["ㄦ", "er"]],
];

// 結合韻母：[注音, 單獨時, 拼聲母時]
const COMPOUNDS = [
  [
    [["ㄧ", "yi", "i"], ["ㄧㄚ", "ya", "ia"], ["ㄧㄛ", "yo", "io"], ["ㄧㄝ", "ye", "ie"], ["ㄧㄠ", "yao", "iao"]],
    [["ㄧㄡ", "you", "iu"], ["ㄧㄢ", "yan", "ian"], ["ㄧㄣ", "yin", "in"], ["ㄧㄤ", "yang", "iang"], ["ㄧㄥ", "ying", "ing"]],
  ],
  [
    [["ㄨ", "wu", "u"], ["ㄨㄚ", "wa", "ua"], ["ㄨㄛ", "wo", "uo"], ["ㄨㄞ", "wai", "uai"], ["ㄨㄟ", "wei", "ui"]],
    [["ㄨㄢ", "wan", "uan"], ["ㄨㄣ", "wen", "un"], ["ㄨㄤ", "wang", "uang"], ["ㄨㄥ", "weng", "ong"]],
  ],
  [
    [["ㄩ", "yu", "u"], ["ㄩㄝ", "yue", "ue"], ["ㄩㄢ", "yuan", "uan"], ["ㄩㄣ", "yun", "un"], ["ㄩㄥ", "yong", "iong"]],
  ],
];

// 聲母：[注音, 拼音]
const INITIALS = [
  [["ㄅ", "b"], ["ㄆ", "p"], ["ㄇ", "m"], ["ㄈ", "f"]],
  [["ㄉ", "d"], ["ㄊ", "t"], ["ㄋ", "n"], ["ㄌ", "l"]],
  [["ㄍ", "g"], ["ㄎ", "k"], ["ㄏ", "h"]],
  [["ㄐ", "j"], ["ㄑ", "q"], ["ㄒ", "x"]],
  [["ㄓ", "zh"], ["ㄔ", "ch"], ["ㄕ", "sh"], ["ㄖ", "r"]],
  [["ㄗ", "z"], ["ㄘ", "c"], ["ㄙ", "s"]],
];

// 鍵盤輸入：以 v 代替 ü
const V_KEYS = [["ㄋㄩ", "nv"], ["ㄌㄩ", "lv"]];

// 拼讀範例：[注音, 聲母, 韻母]；聲母留空 = 單獨成音
const EXAMPLES = [
  [["ㄧㄡ", "", "you"], ["ㄌㄧㄡ", "l", "iu"]],
  [["ㄩㄢ", "", "yuan"], ["ㄐㄩㄢ", "j", "uan"]],
];

/* ───────── 配色 ───────── */
const PALETTES = {
  teal: {
    bg: "#2C575D", card: "#1B464C", cardAlt: "#1B464C", button: "#3D6B71",
    title: "#FFFFFF", sub: "#BCD2D7", zhuyin: "#FFFFFF", solo: "#F0C07C", joined: "#9CD4F6",
  },
  paper: {
    bg: "#FCFCFC", card: "#E8F0F8", cardAlt: "#F4F0E8", button: "#E8F0F8",
    title: "#1E4C86", sub: "#7A7F87", zhuyin: "#1A1A18", solo: "#224B7B", joined: "#954618",
  },
};

function makeTheme(name) {
  const theme = {};
  for (const key of Object.keys(PALETTES.teal)) {
    theme[key] = name === "auto"
      ? Color.dynamic(new Color(PALETTES.paper[key]), new Color(PALETTES.teal[key]))
      : new Color((PALETTES[name] || PALETTES.teal)[key]);
  }
  return theme;
}
const T = makeTheme(THEME);

/* ───────── 版面基準（以 440×956 pt 螢幕的特大小工具為 1 倍） ───────── */
const DESIGN_W = 376;   // 小工具寬
const CONTENT_W = 348;  // 內容寬
const PAD_TOP = 14;
const PAD_BOTTOM = 12;
const GAP = 8;          // 並排卡片的間距
const FLEX_MIN = 8;     // 每個彈性間距預留的最小高度（不隨縮放）
const HEADER_H = 26;    // 標題列高度
const BUTTON_MIN_H = 24; // 換頁按鈕最小高度（不隨縮放，避免太難點）

// contentH：該頁在 1 倍時的固定高度（含上下留白）；flexCount：彈性間距的數量。
// 兩者用來算出不會被裁切的縮放比例。
const PAGES = [
  { title: "韻母", contentH: 580, flexCount: 4, build: buildFinalsPage },
  { title: "聲母", contentH: SHOW_EXAMPLES ? 540 : 448, flexCount: SHOW_EXAMPLES ? 3 : 2, build: buildInitialsPage },
];
const PAGE_COUNT = PAGES.length;

// 實測過的特大小工具尺寸（pt）；其他機型用螢幕寬度估算
const KNOWN_TALL_SIZES = {
  "440x956": { w: 374, h: 606 },
};

let U = 1; // 目前的縮放比例
const u = (n) => Math.round(n * U * 2) / 2;
const fullWidth = () => u(CONTENT_W);
const halfWidth = () => Math.floor(fullWidth() - u(GAP)) / 2; // 兩張並排卡片的寬度，確保加起來不超過內容寬

// 算出整頁放得進小工具的縮放比例
function fitScale(est, spec) {
  const room = est.h - FLEX_MIN * spec.flexCount;
  let s = room / spec.contentH;
  if (HEADER_H * s < BUTTON_MIN_H) s = (room - BUTTON_MIN_H) / (spec.contentH - HEADER_H);
  return Math.min(est.w / DESIGN_W, s);
}

function estimateWidgetSize(family) {
  const scr = Device.screenSize();
  const sw = Math.round(Math.min(scr.width, scr.height));
  const sh = Math.round(Math.max(scr.width, scr.height));
  const tall = family === "extraLargePortrait";
  if (tall && KNOWN_TALL_SIZES[`${sw}x${sh}`]) return KNOWN_TALL_SIZES[`${sw}x${sh}`];
  const w = Device.isPad() ? 340 : sw * 0.84; // 保守估計，寧可略小不要被裁切
  return { w, h: tall ? w * 1.56 : w * 1.03 };
}

/* ───────── 換頁狀態 ───────── */
const STATE_KEY = "pinyin-card-page";

function statePath(fm) {
  return fm.joinPath(fm.libraryDirectory(), STATE_KEY + ".txt");
}

function loadPage() {
  let raw = null;
  try {
    const fm = FileManager.local();
    const path = statePath(fm);
    if (fm.fileExists(path)) raw = fm.readString(path);
  } catch (e) {}
  if (raw === null) {
    try {
      if (Keychain.contains(STATE_KEY)) raw = Keychain.get(STATE_KEY);
    } catch (e) {}
  }
  const n = parseInt(raw, 10);
  return n >= 1 && n <= PAGE_COUNT ? n : 1;
}

function savePage(n) {
  try {
    const fm = FileManager.local();
    fm.writeString(statePath(fm), String(n));
    return;
  } catch (e) {}
  try {
    Keychain.set(STATE_KEY, String(n));
  } catch (e) {}
}

/* ───────── 元件 ───────── */
const zhFont = (size) => (ZHUYIN_FONT ? new Font(ZHUYIN_FONT, u(size)) : Font.semiboldSystemFont(u(size)));
const pyFont = (size) => (PINYIN_FONT ? new Font(PINYIN_FONT, u(size)) : Font.boldSystemFont(u(size)));
const headFont = (size) => Font.boldSystemFont(u(size));

function addText(parent, str, font, color) {
  const t = parent.addText(str);
  t.font = font;
  t.textColor = color;
  t.lineLimit = 1;
  t.minimumScaleFactor = 0.6;
  return t;
}

// 垂直方向的彈性間距：至少 min，多出來的高度平均分給各個彈性間距
function flexGap(col, min) {
  if (min) col.addSpacer(u(min));
  col.addSpacer();
}

// 一格：注音在上，拼音在下（第三行是「拼聲母時」的寫法）
function addCell(row, o, cell) {
  const c = row.addStack();
  c.layoutVertically();
  c.size = new Size(u(o.cellW), 0);
  c.addStack().addSpacer(); // 零高度橫條撐滿欄寬，讓文字一律靠左
  addText(c, cell[0], zhFont(o.zhSize), T.zhuyin);
  addText(c, cell[1], pyFont(o.pySize), T.solo);
  if (cell.length > 2) addText(c, cell[2], pyFont(o.pySize), T.joined);
}

// 卡片：o.width（已換算好的 pt）有值 = 固定寬度；沒有 = 依內容決定寬度
function addCard(parent, o) {
  const outer = parent.addStack();
  outer.backgroundColor = o.color;
  outer.cornerRadius = u(12);
  let body = outer;
  if (o.width) {
    outer.size = new Size(o.width, 0);
    body = outer.addStack(); // 尺寸與內距分開放在兩層，避免互相影響
  }
  body.layoutVertically();
  body.setPadding(u(o.padV), u(o.padL), u(o.padV - 1), u(o.padR));
  o.rows.forEach((cells, i) => {
    if (i > 0) body.addSpacer(u(o.rowGap || 6));
    const row = body.addStack();
    for (const cell of cells) addCell(row, o, cell);
    if (o.width) row.addSpacer(); // 把格子推向左邊，缺格的列也能對齊
  });
  return outer;
}

function addSection(col, title, notes) {
  const row = col.addStack();
  row.bottomAlignContent();
  addText(row, title, headFont(17), T.title);
  for (const [label, color, weight] of notes) {
    row.addSpacer(u(10));
    const font = weight === "regular" ? Font.systemFont(u(13)) : Font.semiboldSystemFont(u(12.5));
    addText(row, label, font, color);
  }
  row.addSpacer();
}

function addPagerButton(parent, symbolName, id, label) {
  const b = parent.addStack();
  const h = Math.max(BUTTON_MIN_H, u(HEADER_H));
  b.size = new Size(Math.max(30, u(32)), h);
  b.cornerRadius = h / 2;
  b.backgroundColor = T.button;
  b.centerAlignContent();
  const symbol = SFSymbol.named(symbolName);
  symbol.applyFont(Font.boldSystemFont(13));
  b.addSpacer();
  const img = b.addImage(symbol.image);
  img.imageSize = new Size(12, 12);
  img.tintColor = T.title;
  b.addSpacer();
  if (typeof b.setAction === "function") b.setAction(label, { id });
}

function addHeader(col, title, page, pinned) {
  const row = col.addStack();
  row.centerAlignContent();
  addText(row, title, headFont(18), T.title);
  row.addSpacer();
  addText(row, `${page}/${PAGE_COUNT}`, Font.mediumSystemFont(u(14)), T.sub);
  if (!pinned) {
    row.addSpacer(u(10));
    addPagerButton(row, "chevron.left", "prev", "上一頁");
    row.addSpacer(u(6));
    addPagerButton(row, "chevron.right", "next", "下一頁");
  }
}

/* ───────── 第 1 頁：韻母＋結合韻母 ───────── */
function buildFinalsPage(col) {
  const small = { cellW: 36, zhSize: 16.5, pySize: 15, padV: 7, padL: 10, padR: 0, color: T.cardAlt };
  const half = halfWidth();

  col.addSpacer(u(10));
  let row = col.addStack();
  addCard(row, { ...small, width: half, rows: [FINALS[0]] });
  row.addSpacer(u(GAP));
  addCard(row, { ...small, width: half, rows: [FINALS[1]] });

  col.addSpacer(u(6));
  row = col.addStack();
  addCard(row, { ...small, width: half, rows: [FINALS[2]] });
  row.addSpacer(u(GAP));
  addCard(row, { ...small, padR: 4, rows: [FINALS[3]] });
  row.addSpacer();

  flexGap(col, 6);
  addSection(col, "結合韻母", [["單獨時", T.solo], ["拼聲母時", T.joined]]);
  col.addSpacer(u(5));
  COMPOUNDS.forEach((rows, i) => {
    if (i > 0) flexGap(col, 5);
    addCard(col, {
      width: fullWidth(), rows, rowGap: 6,
      cellW: 64.5, zhSize: 16.5, pySize: 15, padV: 8, padL: 10, padR: 0, color: T.cardAlt,
    });
  });
  col.addSpacer();
}

/* ───────── 第 2 頁：聲母＋ nv／lv ───────── */
function buildInitialsPage(col) {
  const big = { cellW: 36.5, zhSize: 24, pySize: 21, padV: 12, padL: 11, padR: 0, color: T.card };
  const half = halfWidth();

  col.addSpacer(u(10));
  for (let i = 0; i < INITIALS.length; i += 2) {
    if (i > 0) col.addSpacer(u(GAP));
    const row = col.addStack();
    addCard(row, { ...big, width: half, rows: [INITIALS[i]] });
    row.addSpacer(u(GAP));
    addCard(row, { ...big, width: half, rows: [INITIALS[i + 1]] });
  }

  flexGap(col, 8);
  addSection(col, "鍵盤輸入", [["以 v 代替 ü", T.sub, "regular"]]);
  col.addSpacer(u(5));
  const vRow = col.addStack();
  addCard(vRow, { ...big, cellW: 64, padR: 4, rows: [V_KEYS] });
  vRow.addSpacer();

  if (SHOW_EXAMPLES) {
    flexGap(col, 8);
    addSection(col, "拼讀範例", []);
    col.addSpacer(u(3));
    EXAMPLES.forEach((pair, i) => {
      if (i > 0) col.addSpacer(u(3));
      const row = col.addStack();
      row.centerAlignContent();
      for (const [zh, initial, final] of pair) {
        const z = row.addStack();
        z.size = new Size(u(72), 0);
        addText(z, zh, zhFont(19), T.zhuyin);
        z.addSpacer();

        const a = row.addStack();
        a.size = new Size(u(30), 0);
        addText(a, "→", Font.systemFont(u(15)), T.sub);
        a.addSpacer();

        const p = row.addStack();
        p.size = new Size(u(62), 0);
        if (initial) addText(p, initial, pyFont(19), T.zhuyin);
        addText(p, final, pyFont(19), initial ? T.joined : T.solo);
        p.addSpacer();
      }
      row.addSpacer();
    });
  }
  col.addSpacer();
}

/* ───────── 組裝 ───────── */
function buildWidget(family, page, pinned) {
  const widget = new ListWidget();
  widget.backgroundColor = T.bg;

  if (!["extraLargePortrait", "large", "extraLarge"].includes(family)) {
    widget.setPadding(12, 12, 12, 12);
    const a = widget.addText("注音／拼音對照");
    a.font = Font.boldSystemFont(14);
    a.textColor = T.title;
    widget.addSpacer(4);
    const b = widget.addText("請改用「特大」或「大」尺寸");
    b.font = Font.systemFont(12);
    b.textColor = T.sub;
    return widget;
  }

  const spec = PAGES[page - 1];
  const est = estimateWidgetSize(family);
  U = fitScale(est, spec) * FONT_SCALE;

  widget.setPadding(u(PAD_TOP), 0, u(PAD_BOTTOM), 0);
  const outer = widget.addStack();
  outer.addSpacer();
  const col = outer.addStack();
  col.layoutVertically();
  col.size = new Size(fullWidth(), 0);
  outer.addSpacer();

  if (TAP_ANYWHERE_TO_FLIP && !pinned && typeof col.setAction === "function") {
    col.setAction("換頁", { id: "next" });
  }

  addHeader(col, spec.title, page, pinned);
  spec.build(col);
  return widget;
}

async function preview(page) {
  const tall = buildWidget("extraLargePortrait", page, false);
  if (typeof tall.presentExtraLargePortrait === "function") {
    try {
      await tall.presentExtraLargePortrait();
      return;
    } catch (e) {}
  }
  await buildWidget("large", page, false).presentLarge();
}

/* ───────── 主程式 ───────── */
const param = String(args.widgetParameter ?? "").trim();
const pinnedPage = /^[12]$/.test(param) ? Number(param) : null;

let page = pinnedPage ?? loadPage();
const action = args.widgetAction;
if (!pinnedPage && action && action.id) {
  if (action.id === "next") page = (page % PAGE_COUNT) + 1;
  if (action.id === "prev") page = ((page + PAGE_COUNT - 2) % PAGE_COUNT) + 1;
  savePage(page);
}

if (config.runsInApp) {
  // 在 App 內執行：依序預覽兩頁
  for (let p = 1; p <= PAGE_COUNT; p++) await preview(p);
} else {
  Script.setWidget(buildWidget(config.widgetFamily || "extraLargePortrait", page, pinnedPage !== null));
}
Script.complete();
