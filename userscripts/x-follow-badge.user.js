// ==UserScript==
// @name         X 追蹤狀態標記
// @namespace    x-follow-badge
// @version      1.2.1
// @description  在 x.com 貼文頭像上標示你是否追蹤對方（互追／已追蹤／追蹤你／未追蹤）
// @match        https://x.com/*
// @match        https://twitter.com/*
// @homepageURL  https://github.com/ptntp/scripting/tree/main/userscripts
// @downloadURL  https://raw.githubusercontent.com/ptntp/scripting/main/userscripts/x-follow-badge.user.js
// @updateURL    https://raw.githubusercontent.com/ptntp/scripting/main/userscripts/x-follow-badge.user.js
// @run-at       document-start
// @grant        none
// ==/UserScript==

(() => {
  'use strict';

  // ===== 設定 =====
  const CONFIG = {
    showUnfollowed: true,   // 未追蹤的帳號也顯示紅色 ✕
    showFollowsYou: true,   // 區分「互追」與「追蹤你（你沒回追）」
    ringFollowed: true,     // 已追蹤／互追的頭像加綠色外框
    showInlineLabel: false, // 另外在 @帳號 旁顯示文字標籤
    debug: false,           // 在 Console 印出除錯訊息
  };

  // 頭像右下角圖示（Material Icons 路徑）
  const ICONS = {
    mutual:     'M6.99 11 3 15l3.99 4v-3H14v-2H6.99v-3zM21 9l-3.99-4v3H10v2h7.01v3L21 9z',
    following:  'M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z',
    followsYou: 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z',
    none:       'M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z',
  };

  const LABELS = {
    mutual:     { text: '互追',   title: '你們互相追蹤' },
    following:  { text: '已追蹤', title: '你有追蹤對方' },
    followsYou: { text: '追蹤你', title: '對方追蹤你，但你沒有回追' },
    none:       { text: '未追蹤', title: '你沒有追蹤對方' },
  };

  const CSS = `
    .xfb-av{position:absolute;inset:0;pointer-events:none;z-index:2}
    .xfb-ring{position:absolute;inset:-8%;border-radius:50%;border:2px solid #00ba7c;display:none}
    .xfb-ring-on .xfb-ring{display:block}
    .xfb-icon{position:absolute;right:-15%;bottom:-15%;width:50%;height:50%;border-radius:50%;
      box-sizing:border-box;border:2px solid var(--xfb-bg,#000);display:flex;align-items:center;justify-content:center}
    .xfb-icon svg{width:70%;height:70%;fill:#fff}
    .xfb-av.xfb-s-mutual .xfb-icon,.xfb-av.xfb-s-following .xfb-icon{background:#00ba7c}
    .xfb-av.xfb-s-followsYou .xfb-icon{background:#1d9bf0}
    .xfb-av.xfb-s-none .xfb-icon{background:#f4212e}
    .xfb-label{display:inline-flex;align-items:center;flex-shrink:0;margin:0 4px;padding:0 6px;
      height:16px;line-height:16px;border-radius:8px;font-size:11px;font-weight:700;color:#fff;
      white-space:nowrap;vertical-align:middle}
    .xfb-label.xfb-s-mutual,.xfb-label.xfb-s-following{background:#00ba7c}
    .xfb-label.xfb-s-followsYou{background:#1d9bf0}
    .xfb-label.xfb-s-none{background:#f4212e}
  `;

  const W = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
  const log = (...a) => CONFIG.debug && console.log('[FollowBadge]', ...a);

  // ===== 追蹤關係快取：screen_name（小寫）→ { following, followedBy } =====
  const relations = new Map();

  function setRelation(screenName, following, followedBy) {
    if (!screenName) return false;
    const key = screenName.toLowerCase();
    const prev = relations.get(key);
    const next = {
      following: !!following,
      followedBy: followedBy === undefined ? !!(prev && prev.followedBy) : !!followedBy,
    };
    if (prev && prev.following === next.following && prev.followedBy === next.followedBy) return false;
    relations.set(key, next);
    return true;
  }

  // GraphQL 的 User 物件（新版把 screen_name 放在 core、追蹤狀態放在 relationship_perspectives）
  function isGqlUser(o) {
    return o.__typename !== 'Tweet' && !!o.rest_id &&
      !!((o.core && o.core.screen_name) || (o.legacy && o.legacy.screen_name));
  }

  function readUser(o) {
    if (isGqlUser(o)) {
      const screen = (o.core && o.core.screen_name) || o.legacy.screen_name;
      const rp = o.relationship_perspectives;
      const lg = o.legacy;
      const lgFull = lg && 'followers_count' in lg; // 完整的 legacy 物件，沒有 following 欄位代表 false
      let following, followedBy;
      if (rp && 'following' in rp) following = rp.following;
      else if (lgFull) following = !!lg.following;
      else return false; // 資料不完整，不判斷
      if (rp && 'followed_by' in rp) followedBy = rp.followed_by;
      else if (lgFull) followedBy = !!lg.followed_by;
      return setRelation(screen, following, followedBy);
    }
    // REST v1.1 格式的 user 物件
    if (typeof o.screen_name === 'string' && typeof o.following === 'boolean') {
      return setRelation(o.screen_name, o.following,
        typeof o.followed_by === 'boolean' ? o.followed_by : undefined);
    }
    return false;
  }

  function scan(root) {
    let changed = false;
    let count = 0;
    const stack = [root];
    while (stack.length) {
      const o = stack.pop();
      if (!o || typeof o !== 'object') continue;
      if (++count > 300000) break;
      if (Array.isArray(o)) {
        for (const v of o) if (v && typeof v === 'object') stack.push(v);
        continue;
      }
      if (readUser(o)) changed = true;
      const skipLegacy = isGqlUser(o);
      for (const k in o) {
        if (skipLegacy && k === 'legacy') continue;
        const v = o[k];
        if (v && typeof v === 'object') stack.push(v);
      }
    }
    return changed;
  }

  function ingest(url, data) {
    let changed = scan(data);
    // 你在網頁上按追蹤／取消追蹤時即時更新
    if (data && typeof data.screen_name === 'string') {
      if (/friendships\/create/.test(url)) changed = setRelation(data.screen_name, true) || changed;
      if (/friendships\/destroy/.test(url)) changed = setRelation(data.screen_name, false) || changed;
    }
    if (changed) {
      log('relations updated:', relations.size, url);
      scheduleRender();
    }
  }

  const isApi = (url) => /\/i\/api\/|\/graphql\/|api\.(x|twitter)\.com/.test(url);

  // ===== 攔截 XHR =====
  const XHR = W.XMLHttpRequest && W.XMLHttpRequest.prototype;
  if (XHR) {
    const origOpen = XHR.open;
    const origSend = XHR.send;
    XHR.open = function (method, url) {
      this.__xfbUrl = String(url);
      return origOpen.apply(this, arguments);
    };
    XHR.send = function () {
      const url = this.__xfbUrl || '';
      if (isApi(url)) {
        this.addEventListener('load', () => {
          try {
            let data;
            if (this.responseType === 'json') data = this.response;
            else if (this.responseType === '' || this.responseType === 'text') {
              const t = this.responseText;
              if (!t || (t[0] !== '{' && t[0] !== '[')) return;
              data = JSON.parse(t);
            } else return;
            ingest(url, data);
          } catch (e) { log('XHR parse error', e); }
        });
      }
      return origSend.apply(this, arguments);
    };
  }

  // ===== 攔截 fetch =====
  const origFetch = W.fetch;
  if (typeof origFetch === 'function') {
    W.fetch = function (input) {
      const url = typeof input === 'string' ? input : (input && input.url) || String(input);
      const p = origFetch.apply(this, arguments);
      if (isApi(url)) {
        p.then((res) => {
          const ct = (res.headers && res.headers.get('content-type')) || '';
          if (!ct.includes('json')) return;
          res.clone().json().then((d) => ingest(url, d)).catch(() => {});
        }).catch(() => {});
      }
      return p;
    };
  }

  // ===== 畫面標記 =====
  const HANDLE_RE = /^@([A-Za-z0-9_]{1,15})$/;

  const PROFILE_LINK_SEL = [
    'a[data-testid="AppTabBar_Profile_Link"]',
    ...['個人資料', '個人檔案', '个人资料', 'Profile', 'プロフィール'].map((t) => `nav a[aria-label="${t}"]`),
  ].join(',');

  function getSelfHandle() {
    const a = document.querySelector(PROFILE_LINK_SEL);
    const href = a && a.getAttribute('href');
    return href ? href.replace(/^\//, '').toLowerCase() : null;
  }

  // 貼文裡第一個「@帳號」文字就是作者（引用貼文、內文提及都在它之後）
  function findAuthorHandle(article) {
    const scope = article.querySelector('[data-testid="User-Name"]') || article;
    const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const m = node.nodeValue.trim().match(HANDLE_RE);
      if (m && !(node.parentElement && node.parentElement.closest('.xfb-label'))) {
        return { el: node.parentElement, handle: m[1] };
      }
    }
    return null;
  }

  function getState(rel) {
    if (!rel) return null;
    if (!CONFIG.showFollowsYou) return rel.following ? 'following' : 'none';
    if (rel.following && rel.followedBy) return 'mutual';
    if (rel.following) return 'following';
    if (rel.followedBy) return 'followsYou';
    return 'none';
  }

  const SVG_NS = 'http://www.w3.org/2000/svg';

  // 圖示要放在「跟頭像一樣大」的容器裡，否則外框會被撐成整排標題列那麼寬（例如引用貼文的小頭像）
  function pickAvatarBox(img, link) {
    const wrap = img.closest('.x-avatar') || img.parentElement;
    const r = wrap.getBoundingClientRect();
    const same = (el) => {
      if (!el || el === document.body) return false;
      const b = el.getBoundingClientRect();
      return Math.abs(b.width - r.width) <= 4 && Math.abs(b.height - r.height) <= 4;
    };
    const candidates = [];
    if (link && !link.textContent.trim()) candidates.push(link, link.parentElement);
    else candidates.push(wrap.parentElement);
    for (const el of candidates) {
      if (el && el !== wrap && same(el) && getComputedStyle(el).display !== 'inline') return el;
    }
    return link && !link.textContent.trim() ? link.parentElement : wrap.parentElement;
  }

  // 找作者頭像的容器：舊版網頁用 data-testid，新版網頁（沒有 data-testid）用「連到 /帳號 的頭像圖片」
  function findAvatarBox(article, handle) {
    const old = article.querySelector('[data-testid="Tweet-User-Avatar"]');
    if (old) return old;
    const want = '/' + handle.toLowerCase();
    const imgs = article.querySelectorAll('img[src*="/profile_images/"], img[src*="/default_profile_images/"]');
    for (const img of imgs) {
      const link = img.closest('a');
      if (!link || !article.contains(link) || (link.getAttribute('href') || '').toLowerCase() !== want) continue;
      const box = pickAvatarBox(img, link);
      if (box) {
        const pos = getComputedStyle(box).position;
        if (!pos || pos === 'static') box.style.position = 'relative';
      }
      return box;
    }
    return null;
  }

  function updateAvatar(box, state) {
    let mark = box.querySelector(':scope > .xfb-av');
    if (!state) { if (mark) mark.remove(); return; }
    if (!mark) {
      mark = document.createElement('div');
      const ring = document.createElement('div');
      ring.className = 'xfb-ring';
      const icon = document.createElement('div');
      icon.className = 'xfb-icon';
      const svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.appendChild(document.createElementNS(SVG_NS, 'path'));
      icon.appendChild(svg);
      mark.append(ring, icon);
      box.appendChild(mark);
    }
    if (mark.dataset.state !== state) {
      mark.dataset.state = state;
      const ringOn = CONFIG.ringFollowed && (state === 'following' || state === 'mutual');
      mark.className = 'xfb-av xfb-s-' + state + (ringOn ? ' xfb-ring-on' : '');
      mark.querySelector('path').setAttribute('d', ICONS[state]);
    }
  }

  function updateLabel(found, state) {
    const anchor = found.el.closest('a') || found.el;
    const next = anchor.nextSibling;
    let label = next && next.classList && next.classList.contains('xfb-label') ? next : null;
    if (!state) { if (label) label.remove(); return; }
    if (!label) {
      label = document.createElement('span');
      anchor.after(label);
    }
    if (label.dataset.state !== state) {
      label.dataset.state = state;
      label.className = 'xfb-label xfb-s-' + state;
      label.textContent = LABELS[state].text;
      label.title = LABELS[state].title;
    }
  }

  function render() {
    renderQueued = false;
    const self = getSelfHandle();
    if (document.body) {
      document.documentElement.style.setProperty('--xfb-bg', getComputedStyle(document.body).backgroundColor);
    }
    // 新版網頁的轉推／引用是 article 包 article，同一個頭像只處理一次
    const done = new Set();
    document.querySelectorAll('article').forEach((article) => {
      const found = findAuthorHandle(article);
      if (!found) {
        article.querySelectorAll('.xfb-av, .xfb-label').forEach((m) => {
          if (m.closest('article') === article) m.remove();
        });
        return;
      }
      const key = found.handle.toLowerCase();
      let state = key !== self ? getState(relations.get(key)) : null;
      if (state === 'none' && !CONFIG.showUnfollowed) state = null;
      const box = findAvatarBox(article, found.handle);
      if (box && !done.has(box)) {
        done.add(box);
        updateAvatar(box, state);
      }
      if (!done.has(found.el)) {
        done.add(found.el);
        updateLabel(found, CONFIG.showInlineLabel ? state : null);
      }
    });
  }

  let renderQueued = false;
  function scheduleRender() {
    if (renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(render);
  }

  function start() {
    const style = document.createElement('style');
    style.textContent = CSS;
    (document.head || document.documentElement).appendChild(style);
    new MutationObserver(scheduleRender).observe(document.body, { childList: true, subtree: true });
    scheduleRender();
  }

  // 方便在 Console 檢查：__xFollowBadge.relations
  W.__xFollowBadge = { relations, ingest, render };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
