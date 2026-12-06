/* ==========================================================================
   一城一味 · 城市详情页
   数据全部来自 data.js，图片位留空时回退为渐变海报底图。
   ========================================================================== */

(function () {
  'use strict';

  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* 线上分享链接需要 sharecode 才能访问子页面，站内跳转自动带上 */
  const shareCode = new URLSearchParams(location.search).get('sharecode') || '';
  const withShare = (url) => shareCode ? url + (url.includes('?') ? '&' : '?') + 'sharecode=' + encodeURIComponent(shareCode) : url;

  /* 图片：优先 WebP，失败回退原 JPG；固定 width/height 防止图片到达前撑不开、页面跳动 */
  const IMG_FALLBACK = `onerror="if(this.dataset.jpg){this.src=this.dataset.jpg;this.removeAttribute('data-jpg')}else{this.parentNode.remove()}"`;
  function photoAttrs(src, w, h, { lazy = true } = {}) {
    const webp = src.replace(/\.jpe?g$/i, '.webp');
    return `src="${withShare(webp)}" data-jpg="${withShare(src)}" width="${w}" height="${h}" `
      + `decoding="async" ${lazy ? 'loading="lazy"' : 'loading="eager" fetchpriority="high"'}`;
  }

  /* 店名/地址来自公开资料，做一次属性转义，避免引号破坏模板 */
  const esc = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/"/g, '&quot;')
    .replace(/</g, '&lt;').replace(/>/g, '&gt;');

  /* 每道菜对应的店铺：SHOPS 在 data.js 中，按「城市 + 菜名」关联 */
  function shopsFor(c, dishName) {
    return SHOPS.filter(s => s.cityId === c.id && s.dishes.indexOf(dishName) > -1);
  }

  /* 高德官方 URI：关键词定位，无需 API Key；手机端自动调起高德 App */
  function amapSearchUrl(s, c) {
    return 'https://uri.amap.com/search?keyword=' + encodeURIComponent(s.name) +
      '&city=' + encodeURIComponent(c.name) +
      '&view=map&src=yicheng-yiwei&callnative=1';
  }

  /* 百度官方 URI：路线规划，无需 API Key。有定位用坐标，否则用城市名让地图自行解析 */
  function baiduRouteUrl(s, c, mode, origin) {
    const o = origin && origin.lat != null
      ? origin.lat + ',' + origin.lng
      : (origin || c.name);
    const p = new URLSearchParams({
      origin: o,
      destination: s.name,
      mode: mode,
      region: c.name,
      output: 'html',
      src: 'webapp.yicheng-yiwei.site'
    });
    if (origin && origin.lat != null) p.set('coord_type', 'wgs84');
    return 'https://api.map.baidu.com/direction?' + p.toString();
  }

  /* 还没收录店铺的城市/菜品：用菜名直接在地图里找店，不需要 API Key */
  function amapKeywordUrl(keyword, c) {
    return 'https://uri.amap.com/search?keyword=' + encodeURIComponent(keyword) +
      '&city=' + encodeURIComponent(c.name) + '&view=map&src=yicheng-yiwei&callnative=1';
  }

  function baiduKeywordUrl(keyword, c) {
    const p = new URLSearchParams({
      origin: c.name,
      destination: keyword,
      mode: 'driving',
      region: c.name,
      output: 'html',
      src: 'webapp.yicheng-yiwei.site'
    });
    return 'https://api.map.baidu.com/direction?' + p.toString();
  }

  const root     = $('#cityRoot');
  const shopRoot = $('#shopRoot');
  const crumb    = $('#crumb');

  /* 从 ?id=xxx 取城市 */
  const params = new URLSearchParams(location.search);
  const id = params.get('id');
  const targetDish = params.get('dish'); // 从热吃榜点进来时，要高亮的那道菜
  /* 城市对象由 CSV 提供：数据刷新后要重新查一次，所以用 let 而不是 const */
  let index = -1;
  let city = null;
  function resolveCity() {
    index = CITIES.findIndex(c => c.id === id);
    city = index > -1 ? CITIES[index] : null;
  }

  /* 图片位：有图用图，无图用渐变 + 大字水印兜底 */
  function media({ img, alt, char, c1, c2, className = '', eager = false }) {
    /* 菜品图与城市封面比例不同，按目录推断宽高，避免写死两个常量到处传 */
    const dish = img && img.indexOf('/dishes/') > -1;
    const w = dish ? 640 : 840, h = dish ? 480 : 630;
    const photo = img
      ? `<div class="media-photo">
           <img ${photoAttrs(img, w, h, { lazy: !eager })} ${IMG_FALLBACK} alt="${alt}">
         </div>`
      : '';
    return `
      <div class="media ${className}" style="--c1:${c1};--c2:${c2}">
        <div class="ph-art"><span class="ph-char">${char}</span></div>
        ${photo}
      </div>`;
  }

  /* 每座城市都要有自己的一版标题、描述、分享图和 canonical，
     否则所有详情页在搜索结果与分享卡片里都长成同一个首页。 */
  const SITE = 'https://long123123-meng.github.io/yicheng-yiwei';

  function setMeta(property, content) {
    if (!content) return;
    let el = document.querySelector(`meta[property="${property}"]`);
    if (!el) {
      el = document.createElement('meta');
      el.setAttribute('property', property);
      document.head.appendChild(el);
    }
    el.setAttribute('content', content);
  }

  function setShare({ title, desc, image, url }) {
    document.title = title;
    const d = document.querySelector('meta[name="description"]');
    if (d) d.setAttribute('content', desc);
    setMeta('og:title', title);
    setMeta('og:description', desc);
    setMeta('og:url', url);
    if (image) setMeta('og:image', /^https?:/i.test(image) ? image : `${SITE}/${image}`);
    let link = document.querySelector('link[rel="canonical"]');
    if (!link) {
      link = document.createElement('link');
      link.rel = 'canonical';
      document.head.appendChild(link);
    }
    link.href = url;
  }

  /* 面包屑结构化数据，让搜索结果里显示「首页 / 目的地 / 杭州」而不是一串链接 */
  function breadcrumbLD(items) {
    const el = document.createElement('script');
    el.type = 'application/ld+json';
    el.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: items.map((it, i) => ({
        '@type': 'ListItem', position: i + 1, name: it.name, item: it.url
      }))
    });
    document.head.appendChild(el);
  }

  function rankOf(dishName) {
    const i = RANKING.findIndex(r => r.dish === dishName);
    return i > -1 ? i + 1 : 0;
  }

  function renderCrumb() {
    const name = city ? city.name : '未找到';
    crumb.innerHTML = `
      <a href="${withShare('index.html')}">首页</a><i>/</i>
      <a href="${withShare('index.html#destinations')}">目的地</a><i>/</i>
      ${shopRoot && city
        ? `<a href="${withShare('city.html?id=' + city.id)}">${name}</a><i>/</i>
           <a href="${withShare('shops.html?id=' + city.id)}">去哪吃</a>
           ${targetDish ? `<i>/</i><span>${esc(targetDish)}</span>` : ''}`
        : `<span>${name}</span>`}`;
  }

  /* 评分口径公开：分项 + 权重 + 免责声明，避免被误读成用户评分 */
  function scoreNote(c) {
    const rows = SCORE_RUBRIC.map((r, i) =>
      `<span><em>${r.name} ${Math.round(r.weight * 100)}%</em><b>${c.scores[i].toFixed(1)}</b></span>`
    ).join('');
    return `
      <details class="score-note">
        <summary>评分怎么来的？<i>编辑评分 · 非用户评价</i></summary>
        <div class="score-note-body">
          <p>五项各打 1–5 分，按权重加权为 5 分制总分。依据本站收录的菜品、价格与本地吃法由编辑整理，不代表大众点评等平台的用户评分，也不是官方结论。</p>
          <div class="score-rows">${rows}</div>
        </div>
      </details>`;
  }

  function renderHero(c) {
    return `
      <section class="city-hero">
        <div class="city-intro">
          <p class="eyebrow"><span class="dot"></span>${c.en} · ${c.badge}</p>
          <h1>${c.name}</h1>
          <p class="city-tagline">${c.tagline}</p>

          <div class="pill-row">
            <span class="pill">${c.cuisine}</span>
            <span class="pill">${REGIONS[c.region].name}风味</span>
          </div>

          <ul class="city-facts">
            <li><span>编辑评分</span><strong class="fact-rating"><i>★</i>${c.rating}</strong></li>
            <li><span>人均预算</span><strong>¥${c.budget[0]}–${c.budget[1]}</strong></li>
            <li><span>必吃</span><strong>${c.mustEat} 道</strong></li>
            <li><span>本期上榜</span><strong>${c.dishes.filter(d => rankOf(d.name)).length} 道</strong></li>
          </ul>

          ${scoreNote(c)}

          <div class="city-actions">
            <a class="btn btn-primary" href="#dishes">看必吃清单</a>
            <a class="btn btn-ghost" href="${withShare('shops.html?id=' + c.id)}">${SHOPS.some(s => s.cityId === c.id) ? '去哪吃 · 名店路线' : '去哪吃 · 地图找店'}</a>
          </div>
        </div>

        <figure class="city-cover">
          ${media({ img: c.cover, alt: `${c.name}城市风景`, char: c.char, c1: c.c1, c2: c.c2, className: 'is-cover' })}
          <figcaption>${c.name} · ${c.badge}</figcaption>
        </figure>
      </section>`;
  }

  function shopCard(s, c) {
    const photo = s.img
      ? `<div class="shop-photo">
           <img ${photoAttrs(s.img, 640, 480)} ${IMG_FALLBACK} alt="${esc(c.name)}街边店铺示意图">
           <span>示意图</span>
         </div>`
      : '';
    const modeLabel = { driving: '百度驾车', transit: '百度公交', walking: '百度步行' };
    const routes = ['driving', 'transit', 'walking'].map(m =>
      `<a class="shop-link route baidu" href="${esc(baiduRouteUrl(s, c, m, null))}" data-shop="${esc(s.id)}" data-provider="baidu" data-mode="${m}" target="_blank" rel="noopener" title="已授权定位时从当前位置规划路线；否则从城市中心规划">${modeLabel[m]}</a>`
    ).join('');
    return `
      <div class="shop-item">
        ${photo}
        <div class="shop-info">
          <h5><a class="shop-name-link" href="${esc(amapSearchUrl(s, c))}" target="_blank" rel="noopener" title="在高德地图查看${esc(s.name)}">${esc(s.name)}</a></h5>
          <p class="shop-addr">${esc((s.district ? s.district + ' · ' : '') + s.address)}</p>
          ${s.note ? `<p class="shop-note">${esc(s.note)}</p>` : ''}
          <div class="shop-links">
            <a class="shop-link route amap" href="${esc(amapSearchUrl(s, c))}" data-shop="${esc(s.id)}" data-provider="amap" data-mode="driving" target="_blank" rel="noopener" title="有坐标时直接规划高德路线；当前无坐标时打开高德查看店铺位置">高德导航</a>
            ${routes}
            <a class="shop-link source" href="${esc(s.source)}" target="_blank" rel="noopener" title="地址来源">来源</a>
          </div>
        </div>
      </div>`;
  }


  /* 口味坐标：辣 / 麻 / 酸 / 甜 四维强度 + 外地人接受门槛 */
  function flavorBlock(d) {
    const f = flavorOf(d.name);
    if (!f) return '';
    const dims = [['辣', f.spicy], ['麻', f.numbing], ['酸', f.sour], ['甜', f.sweet]];
    const bars = dims.map(([label, lv]) => `
          <span class="fd" title="${label}度 ${lv} / 4">
            <em>${label}</em>
            <b class="fd-bars">${[1, 2, 3, 4].map(n => `<i class="${n <= lv ? 'on' : ''}"></i>`).join('')}</b>
          </span>`).join('');
    return `
          <div class="flavor">
            <div class="flavor-row">${bars}
              <span class="flavor-ease lv${f.barrier}" title="外地人友好度：${barrierHint(f.barrier)}">${barrierLabel(f.barrier)}</span>
            </div>
          </div>`;
  }

  function dishCard(c, d, i) {
    const rank = rankOf(d.name);
    const flag = rank ? `<span class="rank-flag">本周热吃榜 No.${rank}</span>` : '';
    const kind = d.kind || '招牌';
    const kindClass = kind === '饮品' ? 'k-drink' : kind === '小吃' ? 'k-snack' : 'k-main';
    const isTarget = targetDish && targetDish === d.name ? ' is-target' : '';
    const shops = shopsFor(c, d.name);
    const shopHref = withShare('shops.html?id=' + c.id + '&dish=' + encodeURIComponent(d.name));
    return `
      <article class="dish-card reveal${isTarget}" style="transition-delay:${i * 70}ms" data-dish="${d.name}">
        <a class="dish-media dish-media-link" href="${shopHref}" aria-label="${shops.length ? '查看' + d.name + '的 ' + shops.length + ' 家名店' : '用地图找' + d.name + '的店'}">
          ${media({
            img: d.img,
            alt: `${c.name}${d.name}`,
            char: d.name.slice(0, 1),
            c1: c.c1,
            c2: c.c2
          })}
          ${flag}
          <span class="dish-kind ${kindClass}">${kind}</span>
        </a>
        <div class="dish-body">
          <div class="dish-head">
            <h3><a href="${shopHref}">${d.name}</a></h3>
            <span class="dish-price">¥${d.price}<i>/${d.unit}</i></span>
          </div>
          <p class="dish-note">${d.note}</p>
          ${flavorBlock(d)}
          ${shops.length ? `
          <a class="dish-shop-cta" href="${shopHref}">
            <span>去哪吃</span>
            <em>${shops.length} 家名店 · 地址与路线</em>
            <i aria-hidden="true">→</i>
          </a>` : `
          <a class="dish-shop-cta is-maps" href="${shopHref}">
            <span>去哪吃</span>
            <em>店铺待收录 · 地图按菜名找店</em>
            <i aria-hidden="true">→</i>
          </a>`}
          <div class="vote" data-vote-dish="${d.name}">
            <div class="vote-summary">
              <span class="vote-rate" data-role="rate">暂无评价</span>
              <span class="vote-count" data-role="count">还没有人评分</span>
            </div>
            <div class="vote-actions">
              <button type="button" class="vote-btn lv1" data-vote="1" aria-label="踩雷，给${d.name}一星">
                <span class="vote-icon" aria-hidden="true">😖</span> 踩雷
              </button>
              <button type="button" class="vote-btn lv2" data-vote="2" aria-label="一般，给${d.name}两星">
                <span class="vote-icon" aria-hidden="true">😐</span> 一般
              </button>
              <button type="button" class="vote-btn lv3" data-vote="3" aria-label="好吃，给${d.name}三星">
                <span class="vote-icon" aria-hidden="true">😋</span> 好吃
              </button>
              <button type="button" class="vote-btn lv4" data-vote="4" aria-label="必吃，给${d.name}四星">
                <span class="vote-icon" aria-hidden="true">🤩</span> 必吃
              </button>
            </div>
            <div class="vote-bar" aria-hidden="true"><i data-role="bar"></i></div>
          </div>
        </div>
      </article>`;
  }

  function subHead(title, idx) {
    return `<div class="dish-subhead"><h3>${title}</h3><span>0${idx} / 02</span></div>`;
  }

  function renderDishes(c) {
    const mains = c.dishes.filter(d => (d.kind || '招牌') === '招牌');
    const extras = c.dishes.filter(d => (d.kind || '招牌') !== '招牌');

    return `
      <section class="dish-section" id="dishes">
        <div class="sec-row">
          <div>
            <p class="eyebrow"><span class="dot"></span>MUST EAT</p>
            <h2>${c.name}必吃清单</h2>
          </div>
          <p class="sec-note">招牌菜 · 街头小吃 · 本地饮品，价格为参考单价。每道菜都标了辣/麻/酸/甜与外地人友好度。</p>
        </div>
        ${subHead('招牌必吃', 1)}
        <div class="dish-grid">${mains.map((d, i) => dishCard(c, d, i)).join('')}</div>
        ${extras.length ? subHead('街头小吃与本地饮品', 2) : ''}
        ${extras.length ? `<div class="dish-grid">${extras.map((d, i) => dishCard(c, d, i)).join('')}</div>` : ''}
        <div class="flavor-legend reveal">
          <p class="flavor-legend-title">口味条怎么读</p>
          <p>菜名下的四格是<b>辣 / 麻 / 酸 / 甜</b>的编辑评级，0–4 格，0 就是基本没有。右侧标签是<b>外地人友好度</b>，分四级：老少皆宜、略有门槛、需要点勇气、挑战级。</p>
          <p class="flavor-legend-note">友好度看的不是辣度，而是第一次来的人能不能顺利吃完——豆汁不辣，但它是挑战级；白切鸡也不辣，但带血骨的吃法让不少人犹豫。</p>
        </div>
      </section>`;
  }

  /* 城市详情页底部：把「去哪吃」引导到独立的第 3 页 */
  function shopCallout(c) {
    const total = SHOPS.filter(s => s.cityId === c.id).length;
    if (!total) return '';
    return `
      <section class="shop-callout reveal">
        <div>
          <p class="eyebrow"><span class="dot"></span>WHERE TO EAT</p>
          <h2>${c.name}去哪吃</h2>
          <p>点任意一道菜的「去哪吃」，就能直接看这道菜的 ${total} 家名店、地址和路线。</p>
        </div>
        <a class="btn btn-primary" href="${withShare('shops.html?id=' + c.id)}">打开名店清单 <span aria-hidden="true">→</span></a>
      </section>`;
  }

  /* 避坑档案：三条编辑经验，写在选店之前 */
  function pitfallsBlock(dish) {
    const p = pitfallsOf(dish.name);
    if (!p) return '';
    return `
        <div class="pitfalls">
          <div class="pitfalls-head">
            <span class="pitfalls-title">避坑档案</span>
            <em>三条编辑经验 · 不接商家推广</em>
          </div>
          <ul class="pitfalls-list">
            <li><span class="pf-key">怎么认</span><p>${esc(p[0])}</p></li>
            <li><span class="pf-key">什么时候</span><p>${esc(p[1])}</p></li>
            <li><span class="pf-key">点多少</span><p>${esc(p[2])}</p></li>
          </ul>
        </div>`;
  }

  /* 第 3 页的兜底：这座城市（或这道菜）还没收录到能核实的店，就给出地图入口 */
  function renderShopEmpty(c, dish, hasOthers) {
    const list = dish ? [dish] : c.dishes;
    const title = dish ? `${dish.name}去哪吃` : `${c.name}去哪吃`;
    const rows = list.map(d => `
      <li class="se-row">
        <div class="se-main">
          <div class="se-head">
            <b>${esc(d.name)}</b>
            <span class="se-meta">¥${d.price}/${esc(d.unit)} · ${esc(d.kind || '招牌')}</span>
          </div>
          <p class="se-note">${esc(d.note)}</p>
          ${pitfallsBlock(d)}
        </div>
        <div class="se-actions">
          <a class="btn btn-ghost shop-link amap" href="${amapKeywordUrl(d.name + ' ' + c.name, c)}"
             target="_blank" rel="noopener">高德找店</a>
          <a class="btn btn-ghost shop-link baidu" href="${baiduKeywordUrl(d.name, c)}"
             target="_blank" rel="noopener">百度路线</a>
        </div>
      </li>`).join('');

    const lead = dish
      ? `这道菜在${c.name}的店，我们还没收到能核实门牌号的那一批。先用地图按菜名搜，出来的结果一样能直接导航过去。`
      : `本站只写能查到门牌号的店，${c.name}这批还没整理完。下面每道菜都留了地图入口，按菜名搜，比在点评里翻半天更快。`;

    shopRoot.innerHTML = `
      <section class="city-hero shop-hero">
        <div class="city-intro">
          <p class="eyebrow"><span class="dot"></span>WHERE TO EAT · ${esc(c.en)}</p>
          <h1>${esc(title)}</h1>
          <p class="city-tagline">${lead}</p>
          <div class="shop-hero-meta">
            <span><b>${list.length}</b> 道菜</span><i>·</i>
            <span>地图直连</span><i>·</i>
            <span>不用注册</span>
          </div>
          <div class="city-actions">
            <a class="btn btn-primary" href="${withShare('city.html?id=' + c.id + (dish ? '&dish=' + encodeURIComponent(dish.name) : ''))}${dish ? '#dishes' : ''}">返回必吃清单</a>
            ${hasOthers ? `<a class="btn btn-ghost" href="${withShare('shops.html?id=' + c.id)}">看已收录的菜</a>`
                        : `<a class="btn btn-ghost" href="${withShare('index.html#destinations')}">全部城市</a>`}
          </div>
        </div>
        <figure class="city-cover shop-cover">
          ${media({
            img: dish ? dish.img : c.cover,
            alt: dish ? `${c.name}${dish.name}` : `${c.name}城市风景`,
            char: dish ? dish.name.slice(0, 1) : c.char,
            c1: c.c1,
            c2: c.c2,
            className: 'is-cover'
          })}
          <figcaption>${esc(c.name)} · ${esc(dish ? dish.name : c.badge)}</figcaption>
        </figure>
      </section>

      <section class="shop-empty reveal">
        <div class="shop-empty-head">
          <div>
            <p class="eyebrow"><span class="dot"></span>STILL COLLECTING</p>
            <h2>${dish ? '这道菜先按地图找' : '这座城的店，还在整理'}</h2>
            <p>店名和地址必须核过门牌才写，宁可空着也不编。地图入口已经按「菜名 + 城市」填好，点开就是搜索结果。</p>
          </div>
          <span class="shop-empty-badge">高德 / 百度 直达</span>
        </div>
        <ul class="shop-empty-list">${rows}</ul>
      </section>`;

    enhanceBaiduLinks();
  }

  /* 第 3 页：点某道菜后，直接看这道菜的名店与路线 */
  function renderShopPage(c) {
    const allGroups = c.dishes
      .map(d => ({ dish: d, shops: shopsFor(c, d.name) }))
      .filter(g => g.shops.length);
    const focus = targetDish ? allGroups.find(g => g.dish.name === targetDish) : null;

    /* 没有店铺数据时走地图兜底页，避免出现空白页 */
    if (!allGroups.length) {
      renderShopEmpty(c, targetDish ? c.dishes.find(d => d.name === targetDish) : null, false);
      return;
    }
    if (targetDish && !focus) {
      renderShopEmpty(c, c.dishes.find(d => d.name === targetDish), true);
      return;
    }
    const groups = focus ? [focus] : allGroups;
    const total = allGroups.reduce((n, g) => n + g.shops.length, 0);
    const heroDish = focus ? focus.dish : null;

    const chips = allGroups.map(g => {
      const href = withShare('shops.html?id=' + c.id + '&dish=' + encodeURIComponent(g.dish.name));
      const active = focus && focus.dish.name === g.dish.name ? ' is-active' : '';
      return `<a class="${active}" href="${href}">${esc(g.dish.name)}<em>${g.shops.length}</em></a>`;
    }).join('');

    const sections = groups.map((g, i) => `
      <section class="shop-group reveal" id="shop-g${i}">
        <div class="shop-group-head">
          <div class="shop-group-title">
            <span class="shop-kind">${esc(g.dish.kind || '招牌')}</span>
            <h2>${esc(g.dish.name)}</h2>
          </div>
          <span class="shop-group-meta">${g.shops.length} 家 · 参考 ¥${g.dish.price}/${esc(g.dish.unit)}</span>
        </div>
        <p class="shop-group-note">${esc(g.dish.note)}</p>
        ${pitfallsBlock(g.dish)}
        <div class="shop-list shop-list-page${g.shops.length === 1 ? ' is-single' : ''}">${g.shops.map(s => shopCard(s, c)).join('')}</div>
      </section>`).join('');

    const heroTitle = focus ? `${focus.dish.name}去哪吃` : `${c.name}去哪吃`;
    const heroLead = focus
      ? `在${c.name}，做${focus.dish.name}比较出名的 ${focus.shops.length} 家店。地址、地图和路线都在下面，选一家直接出发。`
      : `${c.name}的必吃菜按菜品整理成一张名店清单，找店、看地址、直接打开地图导航。`;
    const heroMeta = focus
      ? `<span><b>${focus.shops.length}</b> 家店</span><i>·</i>
         <span>参考 ¥${focus.dish.price}/${esc(focus.dish.unit)}</span><i>·</i>
         <span>${esc(focus.dish.kind || '招牌')}</span>`
      : `<span><b>${allGroups.length}</b> 道菜</span><i>·</i>
         <span><b>${total}</b> 家店</span><i>·</i>
         <span>地址来自公开资料</span>`;
    const backHref = focus
      ? withShare('city.html?id=' + c.id + '&dish=' + encodeURIComponent(focus.dish.name)) + '#dishes'
      : withShare('city.html?id=' + c.id);

    shopRoot.innerHTML = `
      <section class="city-hero shop-hero">
        <div class="city-intro">
          <p class="eyebrow"><span class="dot"></span>WHERE TO EAT · ${esc(c.en)}</p>
          <h1>${esc(heroTitle)}</h1>
          <p class="city-tagline">${esc(heroLead)}</p>
          <div class="shop-hero-meta">${heroMeta}</div>
          <div class="city-actions">
            <a class="btn btn-primary" href="${backHref}">返回必吃清单</a>
            <a class="btn btn-ghost" href="${focus ? withShare('shops.html?id=' + c.id) : withShare('index.html#destinations')}">${focus ? '看全部菜' : '全部城市'}</a>
          </div>
        </div>
        <figure class="city-cover shop-cover">
          ${media({
            img: heroDish ? heroDish.img : c.cover,
            alt: heroDish ? `${c.name}${heroDish.name}` : `${c.name}城市风景`,
            char: heroDish ? heroDish.name.slice(0, 1) : c.char,
            c1: c.c1,
            c2: c.c2,
            className: 'is-cover'
          })}
          <figcaption>${esc(c.name)} · ${esc(heroDish ? heroDish.name : c.badge)}</figcaption>
        </figure>
      </section>

      <nav class="shop-jump" aria-label="按菜品查找店铺">
        <span class="shop-jump-label">${focus ? '换一道菜' : '按菜品找店'}</span>
        <div class="shop-jump-list">${chips}</div>
      </nav>

      <div class="shop-groups">${sections}</div>`;

    enhanceBaiduLinks();
  }

  function renderTips(c) {
    const items = c.tips.map(t => `<li>${t}</li>`).join('');
    return `
      <section class="tips reveal">
        <p class="eyebrow"><span class="dot"></span>LOCAL TIPS</p>
        <h2>本地人怎么吃</h2>
        <ol class="tips-list">${items}</ol>
      </section>`;
  }

  function renderNav(c) {
    const prev = CITIES[(index - 1 + CITIES.length) % CITIES.length];
    const next = CITIES[(index + 1) % CITIES.length];
    return `
      <nav class="city-nav" aria-label="城市切换">
        <a class="nav-prev" href="${withShare('city.html?id=' + prev.id)}">
          <span>上一站</span><strong>${prev.name}</strong>
        </a>
        <a class="nav-next" href="${withShare('city.html?id=' + next.id)}">
          <span>下一站</span><strong>${next.name}</strong>
        </a>
      </nav>`;
  }

  function renderMissing(target = root) {
    target.innerHTML = `
      <section class="city-missing">
        <p class="eyebrow"><span class="dot"></span>NOT FOUND</p>
        <h1>这座城市还没收录</h1>
        <p>可能链接里的城市编号不对，回首页看看已经上线的 ${CITIES.length} 座城。</p>
        <a class="btn btn-primary" href="${withShare('index.html#destinations')}">返回全部城市</a>
      </section>`;
  }

  /* ------------------------------------------------------------------
     菜品评价：云端共享的四级口味评分
  ------------------------------------------------------------------ */
  function initReviews() {
    const R = window.DishReviews;
    const boxes = Array.from(document.querySelectorAll('.vote'));
    if (!boxes.length) return;

    if (R && typeof R.init === 'function') R.init();
    if (!R || !R.isReady()) {
      console.info('[一城一味] 评分服务未配置：在 assets/js/config.js 填入 supabaseUrl 与 supabaseAnonKey 即可启用。'
        + '可先用 tools/cloud-check.html 自检连通性与权限。');
      boxes.forEach(b => {
        b.classList.add('is-offline');
        const s = b.querySelector('[data-role="count"]');
        if (s) s.textContent = '评价服务暂不可用';
      });
      return;
    }

    const fmt = (box, stat, mine) => {
      const l1 = +stat[1] || 0;
      const l2 = +stat[2] || 0;
      const l3 = +stat[3] || 0;
      const l4 = +stat[4] || 0;
      const total = +stat.total || (l1 + l2 + l3 + l4);
      const avg = +stat.avg || (total ? (l1 + l2 * 2 + l3 * 3 + l4 * 4) / total : 0);
      const rate = box.querySelector('[data-role="rate"]');
      const count = box.querySelector('[data-role="count"]');
      const bar = box.querySelector('[data-role="bar"]');
      if (total) {
        const pct = Math.round((l3 + l4) / total * 100);
        rate.textContent = `${avg.toFixed(1)} / 4`;
        rate.classList.add('has-data');
        count.textContent = `推荐 ${pct}% · 必吃 ${l4} / 好吃 ${l3} / 一般 ${l2} / 踩雷 ${l1} · ${total} 票`;
        bar.style.width = `${Math.max(0, Math.min(100, avg / 4 * 100))}%`;
      } else {
        rate.textContent = '暂无评分';
        rate.classList.remove('has-data');
        count.textContent = '还没人评分，来当第一个';
        bar.style.width = '0%';
      }
      box.querySelectorAll('.vote-btn').forEach(btn => {
        const v = +btn.dataset.vote;
        const on = mine === v;
        btn.classList.toggle('is-mine', on);
        btn.setAttribute('aria-pressed', String(on));
      });
    };

    Promise.all([R.fetchStats(city.id), R.fetchMyVotes(city.id)])
      .then(([stats, mine]) => {
        boxes.forEach(b => fmt(b, stats[b.dataset.voteDish] || {}, mine[b.dataset.voteDish]));
      })
      .catch((err) => {
        console.warn('[一城一味] 评分加载失败：', (err && err.message) || err);
        boxes.forEach(b => {
          b.classList.add('is-offline');
          const s = b.querySelector('[data-role="count"]');
          if (s) s.textContent = '评价加载失败，请稍后刷新';
        });
      });

    boxes.forEach(box => {
      box.addEventListener('click', async (e) => {
        const btn = e.target.closest('.vote-btn');
        if (!btn || box.classList.contains('is-busy')) return;
        const choice = +btn.dataset.vote;
        const dish = box.dataset.voteDish;
        if (btn.classList.contains('is-mine')) return; // 已投同一票，忽略

        box.classList.add('is-busy');
        try {
          await R.castVote(city.id, dish, choice);
          // 本地即时更新：追加票后重新统计
          const [stats, mine] = await Promise.all([R.fetchStats(city.id), R.fetchMyVotes(city.id)]);
          fmt(box, stats[dish] || {}, mine[dish]);
          box.classList.add('just-voted');
          setTimeout(() => box.classList.remove('just-voted'), 900);
        } catch (err) {
          const s = box.querySelector('[data-role="count"]');
          if (s) s.textContent = '评分失败，请稍后重试';
        } finally {
          box.classList.remove('is-busy');
        }
      });
    });
  }

  /* 链接本身就是真实地图地址，保证一定可点；已授权定位时再悄悄升级为“从我的位置出发” */
  function enhanceBaiduLinks() {
    const links = Array.from(document.querySelectorAll('.shop-link.baidu'));
    if (!links.length || !navigator.geolocation || !navigator.permissions || !navigator.permissions.query) return;

    navigator.permissions.query({ name: 'geolocation' }).then(res => {
      if (res.state !== 'granted') return;
      navigator.geolocation.getCurrentPosition(
        (geo) => {
          const pos = {
            lat: Number(geo.coords.latitude).toFixed(6),
            lng: Number(geo.coords.longitude).toFixed(6)
          };
          links.forEach(a => {
            const s = SHOPS.find(x => x.id === a.dataset.shop);
            if (s && city) a.href = baiduRouteUrl(s, city, a.dataset.mode, pos);
          });
        },
        () => { /* 定位失败就保留城市中心路线，不影响点击 */ },
        { timeout: 5000, maximumAge: 300000 }
      );
    }).catch(() => {});
  }

  function revealAll() {
    const els = Array.from(document.querySelectorAll('.reveal'));
    if (reduceMotion || !('IntersectionObserver' in window)) {
      els.forEach(el => el.classList.add('in'));
      return;
    }
    const io = new IntersectionObserver((entries) => {
      entries.forEach(e => {
        if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
      });
    }, { threshold: 0.15 });
    els.forEach(el => io.observe(el));
    setTimeout(() => els.forEach(el => el.classList.add('in')), 2000);
  }

  let chromeBound = false;
  function bindChrome() {
    if (chromeBound) return;   // 数据刷新会重跑 init，全局监听只能绑一次
    chromeBound = true;
    // 搜索按钮回到首页搜索区
    const searchBtn = $('#searchToggle');
    if (searchBtn) searchBtn.addEventListener('click', () => { location.href = withShare('index.html#destinations'); });

    // 吸顶阴影
    const header = $('.site-header');
    if (!header) return;
    const onScroll = () => header.classList.toggle('is-scrolled', window.scrollY > 12);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  function init(isRefresh) {
    resolveCity();   // CSV 可能已经换了一份，重新取城市对象
    renderCrumb();

    if (!city) {
      document.title = '未找到该城市 · 一城一味';
      renderMissing(shopRoot || root);
      return;
    }

    bindChrome();

    if (shopRoot) {
      const title = targetDish
        ? `${targetDish}去哪吃 · ${city.name} · 一城一味`
        : `${city.name}去哪吃 · 一城一味`;
      const desc = targetDish
        ? `${city.name}${targetDish}去哪吃：具体店铺、地址与高德/百度地图路线。`
        : `${city.name}去哪吃：按菜品整理的名店、地址与高德/百度地图路线。`;
      setShare({
        title,
        desc,
        image: (targetDish ? (city.dishes.find(d => d.name === targetDish) || {}).img : null) || city.cover,
        url: `${SITE}/shops.html?id=${city.id}${targetDish ? '&dish=' + encodeURIComponent(targetDish) : ''}`
      });
      breadcrumbLD([
        { name: '首页', url: `${SITE}/` },
        { name: city.name, url: `${SITE}/city.html?id=${city.id}` },
        { name: targetDish ? `${targetDish}去哪吃` : '去哪吃', url: `${SITE}/shops.html?id=${city.id}` }
      ]);
      renderShopPage(city);
      revealAll();
      return;
    }

    setShare({
      title: `${city.name}必吃美食 · 一城一味`,
      desc: `${city.name}必吃美食：${city.dishes.map(d => d.name).join('、')}。${city.tagline}人均 ${city.budget[0]}–${city.budget[1]} 元。`,
      image: city.cover,
      url: `${SITE}/city.html?id=${city.id}`
    });
    breadcrumbLD([
      { name: '首页', url: `${SITE}/` },
      { name: '目的地', url: `${SITE}/#destinations` },
      { name: city.name, url: `${SITE}/city.html?id=${city.id}` }
    ]);

    root.innerHTML = renderHero(city) + renderDishes(city) + shopCallout(city) + renderTips(city) + renderNav(city);
    revealAll();
    initReviews();
    enhanceBaiduLinks();

    // 从热吃榜跳来时，把用户点的那道菜滚到眼前并高亮（数据刷新时不做，别打断阅读）
    if (targetDish && !isRefresh) {
      const el = $('.dish-card.is-target');
      if (el) {
        setTimeout(() => el.scrollIntoView({
          behavior: reduceMotion ? 'auto' : 'smooth', block: 'center'
        }), 320);
      }
    }

  }

  const start = () => {
    init(false);
    /* 数据变了：重渲染当前页，并保持用户原来的阅读位置 */
    window.addEventListener('data:changed', () => {
      const y = window.scrollY;
      init(true);
      window.scrollTo({ top: y, behavior: 'auto' });
    });
  };

  if (window.DATA_READY && typeof window.DATA_READY.then === 'function') {
    window.DATA_READY.then(start, start);
  } else if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
