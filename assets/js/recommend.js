/* ==========================================================================
   一城一味 · 游客推荐城市
   - 公开读取：所有人都能看到最新投稿
   - 匿名提交：每台设备生成随机标识，一天最多 3 条
   - 图片处理：浏览器内压缩为 JPG 后随记录一起保存，不使用公开存储桶
   ========================================================================== */
(function () {
  'use strict';

  var CFG = window.APP_CONFIG || {};
  var SB_URL = String(CFG.supabaseUrl || '').replace(/\/+$/, '');
  var SB_KEY = CFG.supabaseAnonKey || '';
  var PICK_TABLE = CFG.pickTable || 'visitor_picks';

  var MAX_PHOTO_CHARS = 560000;
  var MAX_PER_DAY = 3;
  var DAY_MS = 24 * 60 * 60 * 1000;

  var form = document.getElementById('recForm');
  if (!form) return;

  var els = {
    city: document.getElementById('recCity'),
    region: document.getElementById('recRegion'),
    dish: document.getElementById('recDish'),
    contributor: document.getElementById('recContributor'),
    reason: document.getElementById('recReason'),
    countNum: document.getElementById('recCountNum'),
    photo: document.getElementById('recPhoto'),
    photoLabel: document.getElementById('recPhotoLabel'),
    thumb: document.getElementById('recThumb'),
    thumbImg: document.getElementById('recThumbImg'),
    photoClear: document.getElementById('recPhotoClear'),
    status: document.getElementById('recStatus'),
    submit: document.getElementById('recSubmit'),
    list: document.getElementById('recList'),
    empty: document.getElementById('recEmpty'),
    total: document.getElementById('recTotal')
  };

  var ready = false;
  var busy = false;
  var photoData = null;

  var DEVICE_KEY = (function () {
    try {
      var k = localStorage.getItem('ycwy_recommender');
      if (!k) {
        k = 'r_' + (crypto.randomUUID
          ? crypto.randomUUID()
          : Math.random().toString(36).slice(2) + Date.now());
        localStorage.setItem('ycwy_recommender', k);
      }
      return k;
    } catch (e) {
      return 'r_' + Math.random().toString(36).slice(2) + Date.now();
    }
  })();

  function initCloud() {
    ready = !!(SB_URL && SB_KEY);
    return ready;
  }

  /* 认证头：旧版 anon JWT 两个头都发；新版 sb_publishable 只走 apikey 头 */
  function authHeaders() {
    var h = { apikey: SB_KEY };
    if (/^eyJ/.test(SB_KEY)) h.Authorization = 'Bearer ' + SB_KEY;
    return h;
  }

  /* Supabase 的 REST 接口（PostgREST）：表名后面直接接查询串，无需 SDK */
  function rest(path, opts) {
    opts = opts || {};
    var headers = authHeaders();
    headers['Content-Type'] = 'application/json';
    if (opts.prefer) headers.Prefer = opts.prefer;

    return fetch(SB_URL + '/rest/v1/' + path, {
      method: opts.method || 'GET',
      headers: headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined
    }).then(function (res) {
      if (!res.ok) {
        return res.text().then(function (t) {
          var msg = res.status + ' ' + res.statusText;
          try {
            var j = JSON.parse(t);
            /* 把 PostgreSQL 错误码带上，friendlyError 才能给出人话 */
            msg = (j.code ? j.code + ' ' : '') + (j.message || j.hint || msg);
          } catch (e) { /* 非 JSON 错误体 */ }
          throw new Error(msg);
        });
      }
      return (opts.method === 'POST') ? true : res.json();
    });
  }

  function setStatus(text, kind) {
    if (!els.status) return;
    els.status.textContent = text || '';
    els.status.className = 'rec-status' + (kind ? ' is-' + kind : '');
  }

  function setBusy(on) {
    busy = !!on;
    if (!els.submit) return;
    els.submit.disabled = busy || !ready;
    els.submit.textContent = busy ? '正在提交…' : '提交推荐';
  }

  function trim(el) {
    return el ? String(el.value || '').trim() : '';
  }

  function updateCounter() {
    if (!els.countNum || !els.reason) return;
    els.countNum.textContent = String(els.reason.value.length);
  }

  function recentTimes() {
    try {
      var arr = JSON.parse(localStorage.getItem('ycwy_rec_times') || '[]');
      if (!Array.isArray(arr)) return [];
      var now = Date.now();
      return arr.filter(function (t) { return typeof t === 'number' && now - t < DAY_MS; });
    } catch (e) {
      return [];
    }
  }

  function recordSubmit() {
    try {
      var arr = recentTimes();
      arr.push(Date.now());
      localStorage.setItem('ycwy_rec_times', JSON.stringify(arr));
    } catch (e) {
      /* 本地计数失败不影响已提交的推荐 */
    }
  }

  function validate() {
    var city = trim(els.city);
    var region = trim(els.region);
    var dish = trim(els.dish);
    var reason = trim(els.reason);
    var contributor = trim(els.contributor);

    if (!city || city.length > 30) return '请填写城市或县城名称，不超过 30 字。';
    if (!region || region.length > 40) return '请填写所在省或市，不超过 40 字。';
    if (!dish || dish.length > 40) return '请填写最想推荐的一道菜，不超过 40 字。';
    if (reason.length < 10 || reason.length > 500) return '推荐理由请写 10 到 500 字。';
    if (contributor.length > 20) return '称呼请控制在 20 字以内。';
    if ([city, region, dish, reason, contributor].some(function (s) { return /[<>]/.test(s); })) {
      return '内容里不能包含尖括号。';
    }
    return null;
  }

  function friendlyError(err) {
    var msg = (err && err.message) ? String(err.message) : '';
    if (/42501/.test(msg)) return '没有提交权限，请稍后重试。';
    if (/23505/.test(msg)) return '这条推荐已经提交过。';
    if (/network|fetch|failed/i.test(msg)) return '网络连接失败，请检查后重试。';
    return msg.length > 80 ? '提交失败，请稍后重试。' : (msg || '提交失败，请稍后重试。');
  }

  /* 浏览器内压缩为 JPG：最长边 1000px，优先控制体积 */
  function compressImage(file) {
    if (!file) return Promise.resolve(null);
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
      return Promise.reject(new Error('请选择 JPG、PNG 或 WebP 图片。'));
    }
    if (file.size > 8 * 1024 * 1024) {
      return Promise.reject(new Error('原图请控制在 8MB 以内。'));
    }

    var url = URL.createObjectURL(file);
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error('图片读取失败，请换一张。')); };
      img.src = url;
    }).then(function (img) {
      URL.revokeObjectURL(url);

      function drawAt(maxSide) {
        var w = img.naturalWidth || img.width;
        var h = img.naturalHeight || img.height;
        var scale = Math.min(1, maxSide / Math.max(w, h));
        var canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(w * scale));
        canvas.height = Math.max(1, Math.round(h * scale));
        var ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        return canvas;
      }

      function encode(canvas, quality) {
        return canvas.toDataURL('image/jpeg', quality);
      }

      var canvas = drawAt(1000);
      var quality = 0.72;
      var out = encode(canvas, quality);

      while (out.length > MAX_PHOTO_CHARS && quality > 0.45) {
        quality = Math.max(0.45, quality - 0.09);
        out = encode(canvas, quality);
      }

      if (out.length > MAX_PHOTO_CHARS) {
        canvas = drawAt(700);
        out = encode(canvas, 0.55);
      }
      if (out.length > MAX_PHOTO_CHARS) {
        throw new Error('图片压缩后仍然过大，请换一张更简单的照片。');
      }
      return out;
    }).catch(function (err) {
      URL.revokeObjectURL(url);
      throw err;
    });
  }

  function clearPhoto() {
    photoData = null;
    if (els.photo) els.photo.value = '';
    if (els.photoLabel) els.photoLabel.textContent = '+ 添加一张照片（选填）';
    if (els.thumb) els.thumb.hidden = true;
    if (els.thumbImg) els.thumbImg.removeAttribute('src');
  }

  function validPhoto(data) {
    return typeof data === 'string' && data.indexOf('data:image/jpeg;base64,') === 0;
  }

  function friendlyDate(value) {
    var d = new Date(value);
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' +
      String(d.getDate()).padStart(2, '0');
  }

  function makeCard(row) {
    var card = document.createElement('article');
    card.className = 'rec-card';

    if (!validPhoto(row.photo_data)) card.classList.add('no-photo');
    if (validPhoto(row.photo_data)) {
      var figure = document.createElement('figure');
      figure.className = 'rec-card-photo';
      var img = document.createElement('img');
      img.src = row.photo_data;
      img.alt = row.city_name + ' 的游客照片';
      img.loading = 'lazy';
      figure.appendChild(img);
      card.appendChild(figure);
    }

    var body = document.createElement('div');
    body.className = 'rec-card-body';

    var head = document.createElement('div');
    head.className = 'rec-card-head';
    var name = document.createElement('h4');
    name.textContent = row.city_name || '未命名小城';
    var region = document.createElement('span');
    region.textContent = row.region || '';
    head.appendChild(name);
    head.appendChild(region);
    body.appendChild(head);

    var dish = document.createElement('p');
    dish.className = 'rec-card-dish';
    dish.textContent = '推荐：' + (row.dish || '');
    body.appendChild(dish);

    var reason = document.createElement('p');
    reason.className = 'rec-card-reason';
    reason.textContent = row.reason || '';
    body.appendChild(reason);

    var foot = document.createElement('div');
    foot.className = 'rec-card-foot';
    var who = document.createElement('span');
    who.textContent = (row.contributor ? row.contributor + ' 推荐' : '游客推荐');
    var date = document.createElement('time');
    date.textContent = friendlyDate(row.created_at);
    foot.appendChild(who);
    foot.appendChild(date);
    body.appendChild(foot);

    card.appendChild(body);
    return card;
  }

  async function loadList() {
    if (!ready) return;
    try {
      var rows = await rest(PICK_TABLE +
        '?select=id,city_name,region,dish,reason,contributor,photo_data,created_at' +
        '&status=eq.published&order=created_at.desc&limit=12');
      rows = rows || [];
      els.list.replaceChildren();
      rows.forEach(function (row) { els.list.appendChild(makeCard(row)); });
      els.empty.hidden = rows.length > 0;
      els.empty.textContent = '还没有游客投稿，来做第一个推荐的人。';
      els.total.textContent = rows.length ? '最新 ' + rows.length + ' 条' : '暂无投稿';
    } catch (e) {
      els.empty.hidden = false;
      els.empty.textContent = '推荐列表暂时读取失败，请稍后刷新页面。';
      els.total.textContent = '读取失败';
    }
  }

  els.reason.addEventListener('input', updateCounter);
  els.photo.addEventListener('change', function () {
    var file = els.photo.files && els.photo.files[0];
    if (!file) { clearPhoto(); return; }
    setStatus('正在处理照片…', 'info');
    compressImage(file).then(function (data) {
      photoData = data;
      els.photoLabel.textContent = '已添加：' + file.name;
      els.thumbImg.src = data;
      els.thumb.hidden = false;
      setStatus('照片已就绪，可以提交了。', 'ok');
    }).catch(function (err) {
      clearPhoto();
      setStatus(err.message || '照片处理失败，请换一张。', 'error');
    });
  });

  els.photoClear.addEventListener('click', clearPhoto);

  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    if (!ready) { setStatus('推荐服务未就绪，请稍后刷新页面。', 'error'); return; }
    if (busy) return;

    var error = validate();
    if (error) { setStatus(error, 'error'); return; }
    if (recentTimes().length >= MAX_PER_DAY) {
      setStatus('今天已经推荐过 ' + MAX_PER_DAY + ' 座城市了，明天再来吧。', 'error');
      return;
    }

    setBusy(true);
    setStatus('正在提交推荐…', 'info');
    try {
      await rest(PICK_TABLE, {
        method: 'POST',
        prefer: 'return=minimal',
        body: {
          submitter_key: DEVICE_KEY,
          city_name: trim(els.city),
          region: trim(els.region),
          dish: trim(els.dish),
          reason: trim(els.reason),
          contributor: trim(els.contributor) || null,
          photo_data: photoData,
          status: 'published'
        }
      });

      recordSubmit();
      form.reset();
      clearPhoto();
      updateCounter();
      setStatus('推荐已发布，谢谢你的分享！', 'ok');
      await loadList();
    } catch (err) {
      setStatus(friendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  });

  if (!initCloud()) {
    setBusy(false);
    setStatus('推荐服务未就绪，请检查网络后刷新页面。', 'error');
    els.empty.hidden = false;
    els.empty.textContent = '推荐列表暂时无法连接。';
    els.total.textContent = '连接失败';
  } else {
    setBusy(false);
    loadList();
  }
})();
