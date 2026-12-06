/* ==========================================================================
   一城一味 · Service Worker
   --------------------------------------------------------------------------
   三条规则，按内容类型分开处理：
     页面 / 脚本 / 样式 —— 网络优先：有网就一定拿最新版，没网回退到缓存
     CSV 数据          —— 完全不拦截：数据必须实时，不能被离线缓存住
     图片              —— 缓存优先：体积大、内容不变，命中缓存秒开

   这样既能在断网时打开已看过的页面，又不会出现「改了 CSV 但页面还是旧数据」。
   ========================================================================== */

const CACHE = 'ycwy-shell-v2';

/* 用于离线时兜底的页面骨架（不含 CSV，数据始终走网络） */
const SHELL = [
  './index.html',
  './city.html',
  './shops.html',
  './manifest.webmanifest',
  './assets/css/style.css',
  './assets/js/data.js',
  './assets/js/csv-loader.js',
  './assets/js/config.js',
  './assets/js/app.js',
  './assets/js/city.js',
  './assets/js/flavor.js',
  './assets/js/reviews.js',
  './assets/js/recommend.js',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      /* 逐个缓存：某一个 404 不至于让整个安装失败 */
      .then(c => Promise.allSettled(SHELL.map(url => c.add(url))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;      // 云端接口（Supabase）不缓存

  /* CSV：交给浏览器正常请求，SW 不介入，保证每次都拿到最新内容 */
  if (url.pathname.indexOf('/assets/data/') !== -1) return;

  /* 图片：缓存优先 */
  if (/\.(png|jpe?g|webp|svg|gif|ico)$/i.test(url.pathname)) {
    event.respondWith(
      caches.match(req).then(hit => hit || fetch(req).then(res => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(req, copy));
        }
        return res;
      }).catch(() => hit))
    );
    return;
  }

  /* 页面与脚本：网络优先，失败回退缓存 */
  event.respondWith(
    fetch(req)
      .then(res => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then(hit => {
        if (hit) return hit;
        if (req.mode === 'navigate') return caches.match('./index.html');
        return new Response('', { status: 504, statusText: 'offline' });
      }))
  );
});
