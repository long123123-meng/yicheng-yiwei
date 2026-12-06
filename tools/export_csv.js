#!/usr/bin/env node
/* ==========================================================================
   [一次性迁移工具] 把 data.js 里的硬编码数据导出成 CSV
   注意：data.js 改造为「空壳 + 派生函数」后本脚本不再可用（导出会是空的）。
         历史数据可从 git 历史里取回旧版 data.js 再跑一次。
   --------------------------------------------------------------------------
   用途：一次性迁移。之后所有内容改动都直接改 assets/data/*.csv，
         不再碰 data.js，也不需要再跑这个脚本（除非要把别处的数据重新导一次）。

   用法：node tools/export_csv.js
   输出：assets/data/{cities,dishes,shops,regions,ranking}.csv（UTF-8 带 BOM，Excel 直接双击不乱码）
   ========================================================================== */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'assets', 'data');

/* ---------- 1. 在虚拟机里执行 data.js，取出数据 ---------- */
const src = fs.readFileSync(path.join(ROOT, 'assets', 'js', 'data.js'), 'utf8');
const ctx = { console };
vm.createContext(ctx);
vm.runInContext(
  src + '\n;globalThis.__C=CITIES;globalThis.__S=SHOPS;globalThis.__R=RANKING;globalThis.__G=REGIONS;',
  ctx
);

const CITIES = ctx.__C;
const SHOPS = ctx.__S;
const RANKING = ctx.__R;
const REGIONS = ctx.__G;

/* ---------- 2. CSV 序列化（RFC 4180） ---------- */
function cell(v) {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

function toCsv(headers, rows) {
  const lines = [headers.join(',')];
  rows.forEach(r => lines.push(headers.map(h => cell(r[h])).join(',')));
  // Excel 打开中文 CSV 需要 BOM，否则会按 GBK 解析成乱码；解析端会剥掉 BOM
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

function write(name, headers, rows) {
  const p = path.join(OUT_DIR, name);
  fs.writeFileSync(p, toCsv(headers, rows), 'utf8');
  console.log(`  ${name.padEnd(14)} ${String(rows.length).padStart(4)} 行  ${(fs.statSync(p).size / 1024).toFixed(1)} KB`);
}

/* ---------- 3. 逐表导出 ---------- */
fs.mkdirSync(OUT_DIR, { recursive: true });
console.log('导出到 assets/data/');

/* 风味区：id → 名称 */
write(
  'regions.csv',
  ['id', 'name'],
  Object.keys(REGIONS).map(id => ({ id, name: REGIONS[id].name }))
);

/* 城市：一行一座城；tips 用 | 分隔（CSV 里不嵌套数组） */
const cityRows = [];
CITIES.forEach(c => {
  cityRows.push({
    id: c.id,
    name: c.name,
    char: c.char,
    en: c.en,
    region: c.region,
    cuisine: c.cuisine,
    tagline: c.tagline,
    budget_min: c.budget[0],
    budget_max: c.budget[1],
    score1: c.scores[0],
    score2: c.scores[1],
    score3: c.scores[2],
    score4: c.scores[3],
    score5: c.scores[4],
    badge: c.badge,
    c1: c.c1,
    c2: c.c2,
    cover: c.cover || '',
    tips: (c.tips || []).join('|'),
  });
});
write(
  'cities.csv',
  ['id', 'name', 'char', 'en', 'region', 'cuisine', 'tagline', 'budget_min', 'budget_max', 'score1', 'score2', 'score3', 'score4', 'score5', 'badge', 'c1', 'c2', 'cover', 'tips'],
  cityRows
);

/* 菜品：一行一道菜，用 city_id 关联城市 */
const dishRows = [];
CITIES.forEach(c => {
  (c.dishes || []).forEach(d => {
    dishRows.push({
      city_id: c.id,
      name: d.name,
      price: d.price,
      unit: d.unit || '',
      kind: d.kind || '招牌',
      img: d.img || '',
      note: d.note || '',
    });
  });
});
write('dishes.csv', ['city_id', 'name', 'price', 'unit', 'kind', 'img', 'note'], dishRows);

/* 门店：一行一家，关联城市；dishes 用 | 分隔 */
const shopRows = SHOPS.map(s => ({
  id: s.id,
  city_id: s.cityId,
  name: s.name,
  address: s.address,
  district: s.district || '',
  dishes: (s.dishes || []).join('|'),
  note: s.note || '',
  img: s.img || '',
  source: s.source || '',
}));
write('shops.csv', ['id', 'city_id', 'name', 'address', 'district', 'dishes', 'note', 'img', 'source'], shopRows);

/* 热吃榜：一行一条 */
write(
  'ranking.csv',
  ['dish', 'city', 'note', 'heat'],
  RANKING.map(r => ({ dish: r.dish, city: r.city, note: r.note, heat: r.heat }))
);

/* ---------- 4. 自检 ---------- */
console.log('\n自检：');
console.log(`  城市 ${CITIES.length} / 菜品 ${dishRows.length} / 门店 ${shopRows.length} / 榜单 ${RANKING.length}`);
const missingShops = new Set(shopRows.map(s => s.city_id));
console.log(`  有门店的城市 ${missingShops.size} 个`);
const badRegion = cityRows.filter(c => !REGIONS[c.region]);
if (badRegion.length) console.error('  ✗ 风味区未定义：', badRegion.map(c => c.region));
else console.log('  ✓ 所有城市的风味区都能对应到 regions.csv');
