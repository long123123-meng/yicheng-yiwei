/* ==========================================================================
   CSV 数据加载器
   --------------------------------------------------------------------------
   职责：从 assets/data/*.csv 读取内容 → 组装成 CITIES / REGIONS / SHOPS / RANKING
        → 每 60 秒探测一次（带 cache-busting，绕开 CDN 缓存）
        → 内容有变化就广播 data:changed，页面各自重渲染

   为什么用 CSV：内容改动不需要动代码，用 Excel / 文本编辑器改完保存即可。
   为什么必须走 http：浏览器禁止 file:// 下 fetch 本地文件，双击打开会提示用服务器。
   ========================================================================== */
(function (global) {
  'use strict';

  const BASE = 'assets/data/';
  const FILES = {
    regions: 'regions.csv',
    cities:  'cities.csv',
    dishes:  'dishes.csv',
    shops:   'shops.csv',
    ranking: 'ranking.csv',
  };
  /* 轮询间隔：默认 60 秒。调试时可用 ?poll=3000 临时加快（不小于 2 秒） */
  const POLL_MS = (function () {
    const v = Number(new URLSearchParams(location.search).get('poll'));
    return v >= 2000 ? Math.min(v, 600000) : 60 * 1000;
  })();

  /* ------------------------------------------------------------------
     CSV 解析（RFC 4180：支持引号包裹、字段内逗号、字段内换行、转义引号）
  ------------------------------------------------------------------ */
  function parseCsv(text) {
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);   // 剥掉 Excel 的 BOM
    const rows = [];
    let row = [], field = '', quoted = false;

    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quoted) {
        if (ch === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; }
          else quoted = false;
        } else field += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === ',') { row.push(field); field = ''; }
      else if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
      else if (ch !== '\r') field += ch;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }

    const clean = rows.filter(r => r.some(c => String(c).trim() !== ''));
    if (clean.length < 2) return [];

    const headers = clean.shift().map(h => h.trim());
    return clean.map(r => {
      const o = {};
      headers.forEach((h, i) => { o[h] = r[i] == null ? '' : String(r[i]).trim(); });
      return o;
    });
  }

  /* ------------------------------------------------------------------
     字段工具
  ------------------------------------------------------------------ */
  const num = (v, dft = 0) => {
    const n = Number(String(v).replace(/[^\d.\-]/g, ''));
    return Number.isFinite(n) ? n : dft;
  };
  const splitList = v => String(v || '').split('|').map(s => s.trim()).filter(Boolean);

  /* ------------------------------------------------------------------
     组装：CSV 行 → 页面使用的数据结构
  ------------------------------------------------------------------ */
  function build(raw) {
    /* 风味区：CSV 里没写的 region 用 id 兜底，避免 app.js 取不到名字而崩 */
    const REGIONS = {};
    (raw.regions || []).forEach(r => {
      if (r.id) REGIONS[r.id] = { name: r.name || r.id };
    });

    /* 菜品按城市归组 */
    const byCity = {};
    (raw.dishes || []).forEach(d => {
      if (!d.city_id || !d.name) return;
      (byCity[d.city_id] = byCity[d.city_id] || []).push({
        name: d.name,
        price: num(d.price),
        unit: d.unit || '份',
        kind: d.kind || '招牌',
        img: d.img || null,
        note: d.note || '',
      });
    });

    const CITIES = (raw.cities || []).filter(c => c.id && c.name).map(c => {
      if (!REGIONS[c.region]) REGIONS[c.region] = { name: c.region || '其他' };
      return {
        id: c.id,
        name: c.name,
        char: c.char || c.name.slice(0, 1),
        en: c.en || '',
        region: c.region,
        cuisine: c.cuisine || '',
        tagline: c.tagline || '',
        budget: [num(c.budget_min), num(c.budget_max, num(c.budget_min))],
        scores: [
          num(c.score1, 3), num(c.score2, 3), num(c.score3, 3),
          num(c.score4, 3), num(c.score5, 3),
        ],
        badge: c.badge || '',
        c1: c.c1 || '#F0663F',
        c2: c.c2 || '#9C1F16',
        cover: c.cover || null,
        tips: splitList(c.tips),
        dishes: byCity[c.id] || [],
      };
    });

    const SHOPS = (raw.shops || []).filter(s => s.id && s.city_id).map(s => ({
      id: s.id,
      cityId: s.city_id,
      name: s.name,
      address: s.address || '',
      district: s.district || '',
      dishes: splitList(s.dishes),
      note: s.note || '',
      img: s.img || null,
      source: s.source || '',
    }));

    const RANKING = (raw.ranking || [])
      .filter(r => r.dish && r.city)
      .map(r => ({ dish: r.dish, city: r.city, note: r.note || '', heat: num(r.heat) }))
      .sort((a, b) => b.heat - a.heat);

    /* 派生字段（评分、热度、档位）由 data.js 的口径计算 */
    try {
      computeDerived(CITIES, RANKING);
    } catch (e) {
      console.error('[data] 派生字段计算失败：', e);
    }

    return { CITIES, REGIONS, SHOPS, RANKING };
  }

  /* ------------------------------------------------------------------
     取数：?v= 前缀让 GitHub Pages 的 CDN 缓存失效，保证改完很快能看到新版
  ------------------------------------------------------------------ */
  async function fetchOne(key) {
    const url = BASE + FILES[key] + '?v=' + Date.now();
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error(FILES[key] + ' 返回 ' + res.status);
    return res.text();
  }

  async function fetchAll() {
    const keys = Object.keys(FILES);
    const texts = await Promise.all(keys.map(k =>
      fetchOne(k).catch(err => {
        /* 单个文件失败不致命：regions / ranking 缺失时可以降级 */
        console.warn('[data]', err.message);
        return '';
      })
    ));
    const raw = {};
    keys.forEach((k, i) => { raw[k] = parseCsv(texts[i] || ''); });
    if (!raw.cities.length) throw new Error('没有读到 cities.csv 的内容');
    return { raw, texts };
  }

  /* FNV-1a 32 位：用来判断「这一轮拉到的内容和上一轮是否一样」 */
  function hashOf(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    return h.toString(16);
  }

  /* ------------------------------------------------------------------
     写回全局
  ------------------------------------------------------------------ */
  let version = '';
  function apply(data) {
    global.CITIES = CITIES = data.CITIES;
    global.REGIONS = REGIONS = data.REGIONS;
    global.SHOPS = SHOPS = data.SHOPS;
    global.RANKING = RANKING = data.RANKING;
  }
  /* 同时更新本模块作用域，方便其它脚本读 window.CITIES */
  let CITIES = [], REGIONS = {}, SHOPS = [], RANKING = [];

  /* ------------------------------------------------------------------
     页面提示条：加载失败 / 内容已更新
  ------------------------------------------------------------------ */
  let banner = null;
  function ensureBanner() {
    if (banner && banner.isConnected) return banner;
    banner = document.createElement('div');
    banner.id = 'dataNotice';
    banner.setAttribute('role', 'status');
    banner.setAttribute('aria-live', 'polite');
    banner.style.cssText = [
      'position:fixed', 'left:50%', 'bottom:18px', 'transform:translateX(-50%)',
      'z-index:9999', 'max-width:min(92vw,560px)', 'padding:10px 18px',
      'border-radius:999px', 'font:13px/1.5 -apple-system,"PingFang SC","Microsoft YaHei",sans-serif',
      'box-shadow:0 8px 24px rgba(0,0,0,.18)', 'display:none', 'text-align:center',
      'backdrop-filter:blur(6px)', '-webkit-backdrop-filter:blur(6px)',
    ].join(';');
    document.body.appendChild(banner);
    return banner;
  }

  let bannerTimer = 0;
  function notify(text, tone) {
    const el = ensureBanner();
    el.textContent = text;    el.style.background = tone === 'error' ? 'rgba(160,38,28,.92)' : 'rgba(28,26,24,.9)';
    el.style.color = '#fff';
    el.style.display = 'block';
    clearTimeout(bannerTimer);
    if (tone !== 'error') bannerTimer = setTimeout(() => { el.style.display = 'none'; }, 2600);
  }

  /* ------------------------------------------------------------------
     file:// 打开时的整页说明
     浏览器不允许本地文件读取其它本地文件，CSV 取不到，页面必然是空的。
     与其让访问者面对空白，不如直接说清原因和解决办法。
  ------------------------------------------------------------------ */
  function showFileNotice() {
    if (document.getElementById('fileNotice')) return;
    const box = document.createElement('div');
    box.id = 'fileNotice';
    box.setAttribute('role', 'alertdialog');
    box.setAttribute('aria-label', '需要用本地服务器打开');
    box.innerHTML =
      '<div class="file-notice-card">' +
        '<p class="file-notice-eyebrow">数据没有丢失</p>' +
        '<h2>请用本地服务器打开这个页面</h2>' +
        '<p>「一城一味」的城市、菜品与门店都存放在 CSV 文件里，由页面实时读取渲染。' +
          '浏览器出于安全限制，不允许 <code>file://</code> 页面读取本地文件，' +
          '所以双击 HTML 只能看到空页面。</p>' +
        '<p class="file-notice-label">在项目根目录执行：</p>' +
        '<pre><code>python -m http.server 8000</code></pre>' +
        '<p class="file-notice-label">然后用浏览器访问：</p>' +
        '<p class="file-notice-url">http://localhost:8000</p>' +
        '<p class="file-notice-alt">不想起服务，也可以直接看在线版：' +
          '<a href="https://long123123-meng.github.io/yicheng-yiwei/">long123123-meng.github.io/yicheng-yiwei</a></p>' +
      '</div>';
    document.body.appendChild(box);
  }

  /* ------------------------------------------------------------------
     轮询
  ------------------------------------------------------------------ */
  let timer = 0;
  let lastHash = '';
  let busy = false;

  async function tick(manual) {
    if (busy) return;
    if (document.hidden && !manual) return;   // 用户切走标签页就停，省流量
    busy = true;
    try {
      const { raw, texts } = await fetchAll();
      const h = hashOf(texts.join('\u0001'));
      if (h === lastHash) return;

      apply(build(raw));
      lastHash = h;
      version = new Date().toISOString();
      global.dispatchEvent(new CustomEvent('data:changed', { detail: { version } }));
      if (!manual) notify('内容已更新');
    } catch (e) {
      console.warn('[data] 刷新失败，沿用当前内容', e);
    } finally {
      busy = false;
    }
  }

  function startPolling() {
    clearInterval(timer);
    timer = setInterval(() => tick(false), POLL_MS);
    /* 从后台切回页面时立刻对一次，不用等满 60 秒 */
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) tick(false);
    });
  }

  /* ------------------------------------------------------------------
     启动
  ------------------------------------------------------------------ */
  async function boot() {
    if (location.protocol === 'file:') {
      showFileNotice();
      throw new Error('file:// 不支持加载 CSV');
    }
    const { raw, texts } = await fetchAll();
    apply(build(raw));
    lastHash = hashOf(texts.join('\u0001'));
    version = new Date().toISOString();
    startPolling();
    return { CITIES, REGIONS, SHOPS, RANKING };
  }

  global.DataStore = {
    reload: () => tick(true),
    version: () => version,
    pollMs: POLL_MS,
    isReady: () => CITIES.length > 0,
  };

  /* ------------------------------------------------------------------
     PWA：注册 Service Worker，让「添加到主屏幕」可用、断网能打开看过的页面
     file:// 与 http://IP 属于非安全上下文，浏览器不允许注册，跳过即可
  ------------------------------------------------------------------ */
  (function registerWorker() {
    if (!('serviceWorker' in navigator)) return;
    const secure = location.protocol === 'https:'
      || location.hostname === 'localhost'
      || location.hostname === '127.0.0.1';
    if (!secure) return;
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(err => {
        console.warn('[pwa] Service Worker 注册失败：', err && err.message);
      });
    });
  })();

  global.DATA_READY = boot().catch(err => {
    console.error('[data] 首次加载失败：', err);
    notify('数据加载失败：' + err.message + '。请用本地服务器或线上地址打开', 'error');
    startPolling();       // 仍然定时重试，网络恢复后自动补上
    return { CITIES: [], REGIONS: {}, SHOPS: [], RANKING: [] };
  });
})(window);
