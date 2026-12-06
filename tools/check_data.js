#!/usr/bin/env node
/* ==========================================================================
   CSV 数据自检
   --------------------------------------------------------------------------
   改完 assets/data/*.csv 之后跑一次，能在推送前抓出大部分「手滑」：
     · 城市 id 重复 / 必填列为空
     · 风味区写错（regions.csv 里没有）
     · 菜品挂到不存在的城市
     · 门店关联了该城没有的菜名
     · 热吃榜引用了不存在的城市或菜品
     · 评分不是 5 个 / 超出 1–5 范围
     · 图片路径写错（文件不存在）

   用法：node tools/check_data.js
   退出码 0 = 通过；1 = 有错误，需修 CSV
   ========================================================================== */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DIR = path.join(ROOT, 'assets', 'data');

function parseCsv(text) {
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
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

const read = name => {
  const p = path.join(DIR, name);
  if (!fs.existsSync(p)) throw new Error('缺少文件 ' + name);
  return parseCsv(fs.readFileSync(p, 'utf8'));
};

const errors = [];
const warns = [];
const err = m => errors.push(m);
const warn = m => warns.push(m);

/* ---------- 读取 ---------- */
const regions = read('regions.csv');
const cities = read('cities.csv');
const dishes = read('dishes.csv');
const shops = read('shops.csv');
const ranking = read('ranking.csv');

/* ---------- 风味区 ---------- */
const regionIds = new Set(regions.map(r => r.id));
if (!regionIds.size) err('regions.csv 是空的');

/* ---------- 城市 ---------- */
const cityIds = new Set();
const cityNames = new Map();
cities.forEach((c, i) => {
  const line = i + 2; // CSV 行号（含表头）
  if (!c.id) err(`cities.csv 第 ${line} 行：id 为空`);
  if (!c.name) err(`cities.csv 第 ${line} 行（${c.id}）：name 为空`);
  if (cityIds.has(c.id)) err(`cities.csv 第 ${line} 行：id 重复「${c.id}」`);
  cityIds.add(c.id);
  cityNames.set(c.name, c.id);

  if (c.region && !regionIds.has(c.region)) {
    err(`cities.csv 第 ${line} 行（${c.name}）：风味区「${c.region}」不存在于 regions.csv`);
  }
  const scores = [c.score1, c.score2, c.score3, c.score4, c.score5].map(Number);
  if (scores.some(v => !Number.isFinite(v) || v < 1 || v > 5)) {
    err(`cities.csv 第 ${line} 行（${c.name}）：五维评分必须是 1–5 之间的 5 个数`);
  }
  if (!c.cover) warn(`cities.csv 第 ${line} 行（${c.name}）：没有封面图，页面会用渐变底图`);
  else if (!fs.existsSync(path.join(ROOT, c.cover))) {
    warn(`cities.csv 第 ${line} 行（${c.name}）：封面图不存在 ${c.cover}`);
  }
});

/* ---------- 菜品 ---------- */
const dishByCity = new Map();
dishes.forEach((d, i) => {
  const line = i + 2;
  if (!cityIds.has(d.city_id)) err(`dishes.csv 第 ${line} 行：city_id「${d.city_id}」不存在`);
  if (!d.name) err(`dishes.csv 第 ${line} 行：菜名为空`);
  if (!Number.isFinite(Number(d.price))) err(`dishes.csv 第 ${line} 行（${d.name}）：price 不是数字`);
  if (d.img && !fs.existsSync(path.join(ROOT, d.img))) {
    warn(`dishes.csv 第 ${line} 行（${d.name}）：图片不存在 ${d.img}`);
  }
  if (!dishByCity.has(d.city_id)) dishByCity.set(d.city_id, new Set());
  dishByCity.get(d.city_id).add(d.name);
});

cities.forEach(c => {
  const n = (dishByCity.get(c.id) || new Set()).size;
  if (n === 0) err(`城市「${c.name}」(${c.id}) 没有任何菜品`);
  else if (n < 3) warn(`城市「${c.name}」只有 ${n} 道菜，页面会显得单薄`);
});

/* ---------- 门店 ---------- */
shops.forEach((s, i) => {
  const line = i + 2;
  if (!cityIds.has(s.city_id)) {
    err(`shops.csv 第 ${line} 行（${s.name}）：city_id「${s.city_id}」不存在`);
    return;
  }
  if (!s.name || !s.address) err(`shops.csv 第 ${line} 行：店名或地址为空`);
  const known = dishByCity.get(s.city_id) || new Set();
  String(s.dishes || '').split('|').map(x => x.trim()).filter(Boolean).forEach(dn => {
    if (!known.has(dn)) {
      err(`shops.csv 第 ${line} 行（${s.name}）：关联菜品「${dn}」在该城市菜品表里找不到`);
    }
  });
});

/* ---------- 热吃榜 ---------- */
ranking.forEach((r, i) => {
  const line = i + 2;
  const cid = cityNames.get(r.city);
  if (!cid) { err(`ranking.csv 第 ${line} 行：城市「${r.city}」不存在`); return; }
  const known = dishByCity.get(cid) || new Set();
  if (!known.has(r.dish)) err(`ranking.csv 第 ${line} 行：${r.city} 没有「${r.dish}」这道菜`);
  if (!Number.isFinite(Number(r.heat))) err(`ranking.csv 第 ${line} 行：heat 不是数字`);
});

/* ---------- 汇总 ---------- */
console.log('数据规模：');
console.log(`  城市 ${cities.length} · 菜品 ${dishes.length} · 门店 ${shops.length} · 榜单 ${ranking.length} · 风味区 ${regions.length}`);
console.log(`  有门店的城市 ${new Set(shops.map(s => s.city_id)).size} 个`);

if (warns.length) {
  console.log('\n提醒（不阻断，但值得看一眼）：');
  warns.slice(0, 20).forEach(w => console.log('  · ' + w));
  if (warns.length > 20) console.log(`  …共 ${warns.length} 条`);
}

if (errors.length) {
  console.log('\n错误：');
  errors.slice(0, 40).forEach(e => console.log('  ✗ ' + e));
  if (errors.length > 40) console.log(`  …共 ${errors.length} 条`);
  process.exit(1);
}

console.log('\n✓ 校验通过，可以推送。');
