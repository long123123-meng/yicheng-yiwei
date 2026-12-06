/* ==========================================================================
   一城一味 · 首页交互
   ========================================================================== */

(function () {
  'use strict';

  const $  = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* 线上分享链接需要 sharecode 才能访问子页面，站内跳转自动带上 */
  const shareCode = new URLSearchParams(location.search).get('sharecode') || '';
  const withShare = (url) => shareCode ? url + (url.includes('?') ? '&' : '?') + 'sharecode=' + encodeURIComponent(shareCode) : url;

  /* 图片：优先加载 WebP（体积约为 JPG 的四成），浏览器不支持或加载失败时自动回退原图。
     width / height 必须写上，否则图片到达前卡片会塌陷、滚动位置乱跳。 */
  const IMG_FALLBACK = `onerror="if(this.dataset.jpg){this.src=this.dataset.jpg;this.removeAttribute('data-jpg')}else{this.parentNode.remove()}"`;
  function photoAttrs(src, w, h, { lazy = true } = {}) {
    const webp = src.replace(/\.jpe?g$/i, '.webp');
    return `src="${withShare(webp)}" data-jpg="${withShare(src)}" width="${w}" height="${h}" `
      + `decoding="async" ${lazy ? 'loading="lazy"' : 'loading="eager" fetchpriority="high"'}`;
  }

  const grid     = $('#grid');
  const emptyBox = $('#empty');
  const searchInput = $('#searchInput');

  let state = { region: 'all', query: '', heat: 'all', price: 'all', kind: 'all', rating: 'all' };

  /* ------------------------------------------------------------------
     筛选条件 ↔ URL
     把条件写进地址栏（?q=火锅&region=chuan），刷新、分享、前进后退都能还原，
     同时让「搜索」这类入口可以被直接链接。
  ------------------------------------------------------------------ */
  const URL_MAP = { heat: 'heat', price: 'price', kind: 'kind', rating: 'rating' };

  function readUrlState() {
    const p = new URLSearchParams(location.search);
    state.query = p.get('q') || '';
    const region = p.get('region');
    if (region && (region === 'all' || REGIONS[region])) state.region = region;
    Object.keys(URL_MAP).forEach(k => {
      const v = p.get(k);
      if (v && v !== 'all') state[k] = v;
    });
  }

  let urlTimer = 0;
  function writeUrlState() {
    /* 输入框每敲一个字都会触发筛选，地址栏合并成一次写；
       直接双击打开本地文件时 replaceState 会抛异常，忽略即可，不影响筛选。 */
    clearTimeout(urlTimer);
    urlTimer = setTimeout(() => {
      const p = new URLSearchParams(location.search);
      const q = state.query.trim();
      q ? p.set('q', q) : p.delete('q');
      state.region !== 'all' ? p.set('region', state.region) : p.delete('region');
      Object.keys(URL_MAP).forEach(k => {
        state[k] !== 'all' ? p.set(k, state[k]) : p.delete(k);
      });
      const qs = p.toString();
      try {
        history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash);
      } catch (e) { /* file:// 或跨域预览环境，忽略 */ }
    }, 260);
  }

  /* ------------------------------------------------------------------
     渲染：目的地卡片
     保留要素：分类（菜系 / 风味区）、评分、人均预算、必吃数、详情入口
  ------------------------------------------------------------------ */
  function cardHTML(city, index) {
    const dishNames = city.dishes.map(d => d.name);
    const coverImg = city.cover
      ? `<div class="cover-photo">
           <img ${photoAttrs(city.cover, 840, 630)} ${IMG_FALLBACK} alt="${city.name}城市风景">
           <span class="cover-scrim"></span>
         </div>`
      : '';

    return `
      <a class="card" href="${withShare('city.html?id=' + city.id)}" data-id="${city.id}" data-region="${city.region}"
         data-heat="${city.heatTier}" data-price="${city.priceTier}" data-rating="${city.ratingTier}"
         data-cuisine="${city.cuisine}"
         data-kinds="${(city.richKinds || []).join(' ')}"
         aria-label="${city.name}：${city.cuisine}，人均 ${city.budget[0]} 到 ${city.budget[1]} 元，编辑评分 ${city.rating}"
         data-search="${[city.name, city.en, city.cuisine, city.badge, city.tagline, REGIONS[city.region].name, ...dishNames].join(' ').toLowerCase()}"
         style="--c1:${city.c1};--c2:${city.c2};transition-delay:${Math.min(index, 8) * 55}ms">
        <div class="card-cover">
          <div class="cover-art"><span class="char">${city.char}</span></div>
          ${coverImg}
          <div class="cover-top">
            <span class="badge">${city.badge}</span>
            <span class="rating" title="编辑评分（非用户评价），口径见页面底部说明">${city.rating}</span>
          </div>
          <div class="cover-bottom">
            <h3>${city.name}</h3>
            <span class="cover-en">${city.en}</span>
          </div>
        </div>
        <div class="card-body">
          <div class="card-meta">
            <span class="cuisine">${city.cuisine}</span>
            <span class="sep"></span>
            <span class="region">${REGIONS[city.region].name}风味</span>
            <span class="heat-tag" title="站内热度指数：必吃数 50% + 编辑评分 30% + 热吃榜名次 20%，非真实流量">热度 ${city.heat}</span>
          </div>
          <p class="tagline">${city.tagline}</p>
          <div class="card-foot">
            <span class="foot-stats">
              <b>${city.mustEat}</b> 道必吃<i>·</i>人均 <b>¥${city.budget[0]}–${city.budget[1]}</b>
            </span>
            <span class="go">查看详情 <span aria-hidden="true">→</span></span>
          </div>
        </div>
      </a>`;
  }

  function renderCards() {
    grid.innerHTML = CITIES.map(cardHTML).join('');
    observeCards();
  }

  /* 卡片进场（IntersectionObserver + stagger） */
  function observeCards() {
    const cards = $$('.card', grid);
    if (reduceMotion || !('IntersectionObserver' in window)) {
      cards.forEach(c => c.classList.add('in'));
      return;
    }
    const io = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('in');
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    cards.forEach(c => io.observe(c));
    // 兜底：任何情况下都不允许卡片长期处于不可见状态
    setTimeout(() => cards.forEach(c => c.classList.add('in')), 1800);
  }

  /* ------------------------------------------------------------------
     渲染：跑马灯
  ------------------------------------------------------------------ */
  /* ------------------------------------------------------------------
     渲染：筛选按钮 / 统计数字（均由数据推导，扩城不用改 HTML）
  ------------------------------------------------------------------ */
  function renderFilters() {
    const bar = $('#filterBar');
    if (!bar) return;
    const countOf = key => key === 'all' ? CITIES.length : CITIES.filter(c => c.region === key).length;
    const list = [{ key: 'all', name: '全部' }]
      .concat(Object.keys(REGIONS).map(k => ({ key: k, name: REGIONS[k].name })));

    bar.innerHTML = list.map((r, i) => `
      <button class="filter${i === 0 ? ' is-active' : ''}" data-filter="${r.key}"
              aria-pressed="${i === 0}">${r.name}<span class="count">${countOf(r.key)}</span></button>`).join('');
  }

  /* 食品种类：菜品类型 + 菜系，均由数据推导 */
  function renderKindOptions() {
    const sel = $('#fKind');
    if (!sel) return;
    const kinds = [...new Set(CITIES.flatMap(c => c.dishes.map(d => d.kind || '招牌')))];
    const cuisines = [...new Set(CITIES.map(c => c.cuisine))];
    const kindLabel = { 招牌: '招牌突出（≥4 道）', 小吃: '小吃丰富（≥2 道）', 饮品: '饮品丰富（≥2 道）' };
    const opt = (v, label) => `<option value="${v}">${label || v}</option>`;
    sel.innerHTML = `<option value="all">全部种类</option>
      <optgroup label="按菜品类型（丰富度）">${kinds.map(k => opt(k, kindLabel[k])).join('')}</optgroup>
      <optgroup label="按风味菜系">${cuisines.map(c => opt(c)).join('')}</optgroup>`;
  }

  function renderStats() {
    const mustEat = CITIES.reduce((n, c) => n + c.mustEat, 0);
    const regions = Object.keys(REGIONS).length;
    const set = (sel, val) => {
      const el = $(sel);
      if (!el) return;
      el.dataset.count = val;
      el.textContent = val;
    };
    set('#statCities', CITIES.length);
    set('#statDishes', mustEat);
    set('#statRegions', regions);

    const meta = $('#heroMeta');
    if (meta) meta.innerHTML = `<span class="dot"></span>已收录 ${CITIES.length} 座城市 · ${mustEat} 道必吃`;
  }

  function renderTicker() {
    const track = $('#tickerTrack');
    if (!track) return;
    const items = CITIES.flatMap(c => c.dishes.map(d => `${c.name} · ${d.name}`));
    /* 378 道菜全渲染再复制一份是 700+ 个节点，纯装饰没必要。
       按等距抽样压到 72 条，城市覆盖面不变，DOM 少一个数量级。 */
    const step = Math.max(1, Math.ceil(items.length / 72));
    const picked = items.filter((_, i) => i % step === 0).slice(0, 72);
    const unit = picked.map(t => `<span class="ticker-item">${t}<i>✳</i></span>`).join('');
    track.innerHTML = unit + unit;   // 两份，实现无缝滚动
    // 每个条目约 1.55s，条目变多时保持同样的阅读速度
    track.style.animationDuration = Math.round(picked.length * 1.55) + 's';

    /* 滚出视口就暂停，别让长页面一直空转动画 */
    const box = track.parentNode;
    if (!box || reduceMotion || !('IntersectionObserver' in window)) return;
    new IntersectionObserver(([e]) => {
      box.classList.toggle('is-paused', !e.isIntersecting);
    }, { threshold: 0 }).observe(box);
  }

  /* ------------------------------------------------------------------
     渲染：榜单
  ------------------------------------------------------------------ */
  function renderRanking() {
    const list = $('#rankList');
    if (!list) return;

    /* 按「城市 + 菜名」回查，保证榜单图与榜单文字是同一条数据 */
    const cityOf = name => CITIES.find(c => c.name === name);
    const photoOf = (cityName, dishName) => {
      const city = cityOf(cityName);
      const dish = city && city.dishes.find(d => d.name === dishName);
      return dish && dish.img ? dish.img : null;
    };

    list.innerHTML = RANKING.map((it, i) => {
      const city = cityOf(it.city);
      const img = photoOf(it.city, it.dish);
      const thumb = img
        ? `<span class="rank-thumb"><img ${photoAttrs(img, 640, 480)} ${IMG_FALLBACK} alt="${it.city}${it.dish}"></span>`
        : '';
      /* 整行可点：跳到对应城市的必吃清单，并带上菜名用于高亮 */
      const href = city
        ? withShare(`city.html?id=${city.id}&dish=${encodeURIComponent(it.dish)}#dishes`)
        : withShare('index.html#destinations');
      return `
      <li>
        <a class="rank-item" href="${href}" aria-label="第 ${i + 1} 名：${it.city}${it.dish}，查看该城市必吃清单">
          <span class="rank-no">${String(i + 1).padStart(2, '0')}</span>
          ${thumb}
          <div class="rank-main">
            <strong>${it.dish}</strong>
            <span>${it.city} · ${it.note}</span>
          </div>
          <div class="rank-heat">
            <span class="heat-bar"><i style="--heat:${it.heat / 100}"></i></span>
            ${it.heat}
          </div>
          <span class="rank-go" aria-hidden="true">→</span>
        </a>
      </li>`;
    }).join('');
  }

  /* ------------------------------------------------------------------
     筛选 + 搜索
  ------------------------------------------------------------------ */
  function applyFilters() {
    const q = state.query.trim().toLowerCase();
    let visible = 0;

    $$('.card', grid).forEach(card => {
      const matchRegion = state.region === 'all' || card.dataset.region === state.region;
      const matchQuery  = !q || card.dataset.search.includes(q);
      const matchHeat   = state.heat   === 'all' || card.dataset.heat   === state.heat;
      const matchPrice  = state.price  === 'all' || card.dataset.price  === state.price;
      const matchRating = state.rating === 'all' || card.dataset.rating === state.rating;
      const matchKind   = state.kind   === 'all' ||
        (card.dataset.kinds || '').split(' ').includes(state.kind) ||
        card.dataset.cuisine === state.kind;
      const ok = matchRegion && matchQuery && matchHeat && matchPrice && matchRating && matchKind;

      if (ok) {
        visible++;
        card.style.display = '';
        // 重新触发进场动画
        card.classList.remove('is-out');
        requestAnimationFrame(() => card.classList.add('in'));
      } else {
        card.classList.add('is-out');
        card.style.display = 'none';
      }
    });

    emptyBox.classList.toggle('show', visible === 0);

    // 结果摘要：有筛选时说明命中数量，并列出正在生效的条件
    const summary = $('#filterSummary');
    if (summary) {
      const names = [];
      if (state.region !== 'all') names.push(REGIONS[state.region].name);
      if (state.query.trim()) names.push(`「${state.query.trim()}」`);
      if (state.heat !== 'all') names.push($('#fHeat').selectedOptions[0].textContent);
      if (state.price !== 'all') names.push($('#fPrice').selectedOptions[0].textContent);
      if (state.kind !== 'all') names.push(state.kind);
      if (state.rating !== 'all') names.push($('#fRating').selectedOptions[0].textContent);
      summary.textContent = names.length
        ? `当前条件：${names.join(' · ')} — 共 ${visible} 座城市`
        : `共 ${visible} 座城市 · 热度为站内综合指数，非真实流量`;
    }

    writeUrlState();
  }

  function syncFilterCounts() {
    $$('.filter').forEach(btn => {
      const key = btn.dataset.filter;
      const count = key === 'all' ? CITIES.length : CITIES.filter(c => c.region === key).length;
      const el = $('.count', btn);
      if (el) el.textContent = count;
    });
  }

  function setRegion(key) {
    state.region = key;
    $$('.filter').forEach(b => {
      const on = b.dataset.filter === key;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }

  /* 事件委托：筛选按钮会随数据刷新整批重建，绑在容器上才不会失效 */
  function bindFilters() {
    const bar = $('#filterBar');
    if (!bar) return;
    bar.addEventListener('click', (e) => {
      const btn = e.target.closest('.filter');
      if (!btn || !bar.contains(btn)) return;
      setRegion(btn.dataset.filter);
      applyFilters();
    });
  }

  function bindSearch() {
    const form = $('#heroSearch');

    searchInput.addEventListener('input', () => {
      state.query = searchInput.value;
      // 有关键词时回到"全部"，避免区域筛选把结果挡掉
      if (state.query.trim() && state.region !== 'all') setRegion('all');
      applyFilters();
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      state.query = searchInput.value;
      if (state.query.trim() && state.region !== 'all') setRegion('all');
      applyFilters();
      document.getElementById('destinations').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    $('#searchToggle').addEventListener('click', () => {
      document.getElementById('destinations').scrollIntoView({ behavior: 'smooth' });
      setTimeout(() => searchInput.focus({ preventScroll: true }), 420);
    });

    $$('.tag[data-search]').forEach(tag => {
      tag.addEventListener('click', () => {
        searchInput.value = tag.dataset.search;
        state.query = tag.dataset.search;
        setRegion('all');
        applyFilters();
        document.getElementById('destinations').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });
  }

  function bindAdvancedFilters() {
    const map = { '#fHeat': 'heat', '#fPrice': 'price', '#fKind': 'kind', '#fRating': 'rating' };
    Object.keys(map).forEach(sel => {
      const el = $(sel);
      if (!el) return;
      el.addEventListener('change', () => { state[map[sel]] = el.value; applyFilters(); });
    });

    const reset = $('#filterReset');
    if (reset) reset.addEventListener('click', () => {
      state = { region: 'all', query: '', heat: 'all', price: 'all', kind: 'all', rating: 'all' };
      searchInput.value = '';
      Object.keys(map).forEach(sel => { const el = $(sel); if (el) el.value = 'all'; });
      setRegion('all');
      applyFilters();
    });
  }

  /* ------------------------------------------------------------------
     数字滚动
  ------------------------------------------------------------------ */
  function bindCounters() {
    const nums = $$('.stat strong');
    const run = (el) => {
      const target = Number(el.dataset.count) || 0;
      const suffix = el.dataset.suffix || '';
      const final = target + suffix;
      if (reduceMotion) { el.textContent = final; return; }

      const dur = 1100;
      const t0 = performance.now();
      const tick = (now) => {
        const p = Math.min((now - t0) / dur, 1);
        const eased = 1 - Math.pow(1 - p, 3);
        el.textContent = Math.round(target * eased) + suffix;
        if (p < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      // 兜底：动画结束后强制落到终值，避免掉帧导致数字停在中途
      setTimeout(() => { el.textContent = final; }, dur + 250);
    };

    if (!('IntersectionObserver' in window)) { nums.forEach(run); return; }

    // 首屏内已可见的直接开始，不等观察器回调
    const inView = (el) => {
      const r = el.getBoundingClientRect();
      return r.top < window.innerHeight && r.bottom > 0;
    };
    const rest = nums.filter(el => {
      if (inView(el)) { run(el); return false; }
      return true;
    });

    if (!rest.length) return;
    const io = new IntersectionObserver((entries) => {
      entries.forEach(e => {
        if (e.isIntersecting) { run(e.target); io.unobserve(e.target); }
      });
    }, { threshold: 0.5 });
    rest.forEach(n => io.observe(n));
  }

  /* ------------------------------------------------------------------
     杂项：吸顶阴影 / 榜单热条
  ------------------------------------------------------------------ */
  function bindScrolled() {
    const header = $('.site-header');
    const onScroll = () => header.classList.toggle('is-scrolled', window.scrollY > 12);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  function bindRankingReveal() {
    const section = $('#ranking');
    if (!section) return;
    if (!('IntersectionObserver' in window)) { section.classList.add('in'); return; }
    const io = new IntersectionObserver((entries) => {
      entries.forEach(e => {
        if (e.isIntersecting) { section.classList.add('in'); io.unobserve(section); }
      });
    }, { threshold: 0.25 });
    io.observe(section);
    // 兜底：热力条最终必须显示为真实数值
    setTimeout(() => section.classList.add('in'), 4000);
  }

  function applyUrlStateToControls() {
    if (searchInput && state.query) searchInput.value = state.query;
    Object.keys(URL_MAP).forEach(k => {
      const sel = $('#f' + k.charAt(0).toUpperCase() + k.slice(1));
      if (!sel) return;
      sel.value = state[k];
      // 地址栏里的值不在选项里（手改或旧链接），退回「全部」而不是筛出空结果
      if (sel.value !== state[k]) { sel.value = 'all'; state[k] = 'all'; }
    });
    setRegion(state.region);
  }

  /* ------------------------------------------------------------------
     返回顶部：一屏屏往下翻到页脚时，比一路滚回去省事
  ------------------------------------------------------------------ */
  function renderBackTop() {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'to-top';
    btn.setAttribute('aria-label', '回到顶部');
    btn.innerHTML = '<span aria-hidden="true">↑</span>';
    document.body.appendChild(btn);
    btn.addEventListener('click', () => {
      window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
    });
    const onScroll = () => btn.classList.toggle('show', window.scrollY > 900);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  /* ------------------------------------------------------------------
     初始化
     ------------------------------------------------------------------
     分成两段：
       bindOnce()  只执行一次的事件绑定（重复绑定会导致一次点击触发多次）
       renderAll() 纯渲染，可重复执行 —— CSV 内容变化后只跑这一段
  ------------------------------------------------------------------ */
  function bindOnce() {
    bindFilters();
    bindAdvancedFilters();
    bindSearch();
    bindCounters();
    bindScrolled();
    bindRankingReveal();
    renderBackTop();
  }

  function renderAll() {
    renderFilters();          // 重建风味区按钮（数量会变）
    renderKindOptions();      // 重建「种类」下拉选项
    applyUrlStateToControls();// 把当前筛选状态回填到新控件上
    renderStats();
    syncFilterCounts();
    renderCards();
    renderTicker();
    renderRanking();
    applyFilters();           // 结果摘要 + 卡片显隐
  }

  function init() {
    readUrlState();
    bindOnce();
    renderAll();
  }

  const start = () => {
    init();
    /* 数据变了：只重渲染，不动事件绑定，筛选状态保持原样 */
    window.addEventListener('data:changed', renderAll);
  };

  /* 等 CSV 就绪再渲染。数据没到之前 CITIES 是空数组，提前渲染会出现「0 座城市」 */
  if (window.DATA_READY && typeof window.DATA_READY.then === 'function') {
    window.DATA_READY.then(start, start);
  } else if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
