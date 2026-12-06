/* ==========================================================================
   数据层 —— 只保留「口径」与「派生计算」，内容全部来自 assets/data/*.csv
   --------------------------------------------------------------------------
   城市 / 菜品 / 门店 / 风味区 / 热吃榜 都在 CSV 里，页面不再写死任何一条内容。
   改内容只需要改 CSV（或用 Excel 直接编辑），页面 60 秒内自动拉取新版并重渲染。

   CSV 文件（assets/data/）：
     cities.csv   一行一座城市，score1–score5 是五维评分原始分
     dishes.csv   一行一道菜，用 city_id 关联城市；kind 为空按「招牌」处理
     shops.csv    一行一家门店，dishes 列用 | 分隔多道菜
     regions.csv  风味区 id → 中文名
     ranking.csv  热吃榜，heat 越大越靠前

   本文件由 csv-loader.js 调用 computeDerived() 计算派生字段后填充全局变量。
   直接双击 index.html（file:// 协议）无法 fetch CSV，需用本地服务器打开。
   ========================================================================== */

/* 评分维度：名称 / 权重 / 打分口径 —— 权重改动会影响所有城市的总分 */
const SCORE_RUBRIC = [
  { name: '代表性与辨识度', weight: .30, desc: '这道吃食是否只有此地才吃得到、能否一眼代表这座城' },
  { name: '口碑稳定性',    weight: .25, desc: '是长期公认的老味道，还是一阵风的网络热度' },
  { name: '性价比',        weight: .20, desc: '结合人均预算与招牌菜单价，游客能否吃得值' },
  { name: '体验完整度',    weight: .15, desc: '招牌、小吃、饮品与本地吃法的丰富程度' },
  { name: '游客友好度',    weight: .10, desc: '第一次来是否容易吃到：排队、时令、地域门槛' }
];

/* 按权重加权，保留一位小数 */
function scoreOf(list) {
  return list.reduce((sum, v, i) => sum + (Number(v) || 0) * SCORE_RUBRIC[i].weight, 0).toFixed(1);
}

/* ==========================================================================
   筛选用的派生字段（全部由 CSV 公开数据计算，不另外拍脑袋填数）

   热度指数 0–100 —— 站内热度，不是搜索量或真实流量：
     必吃数（上限 14）占 50% + 编辑评分（3.5–4.7 归一）占 30%
     + 本周热吃榜名次加成 20%（第 1 名 20 分，依次递减到 4 分）
     分档：热门 ≥70 / 适中 50–69 / 小众 <50
   价格档位 —— 取人均预算下限：≤50 经济 / 51–80 适中 / >80 品质
   评分档位 —— ≥4.5 高分 / 4.0–4.4 良好 / <4.0 平实
   ========================================================================== */
function computeDerived(cities, ranking) {
  const RANK_BONUS = [20, 16, 12, 8, 4];

  /* 统一由维度分算出 rating，避免手填造成分数虚高或前后不一致 */
  cities.forEach(c => { c.rating = scoreOf(c.scores); });

  /* 卡片上的「N 道必吃」= 实际收录的菜品数，保证卡片数字与列表、总数三者对得上 */
  cities.forEach(c => { c.mustEat = c.dishes.length; });

  cities.forEach(c => {
    const rankIdx = ranking.findIndex(r => r.city === c.name);
    const base  = Math.min(c.mustEat, 14) / 14 * 50;
    const score = Math.max(0, Math.min(1, (Number(c.rating) - 3.5) / 1.2)) * 30;
    const bonus = rankIdx > -1 ? (RANK_BONUS[rankIdx] || 0) : 0;
    c.heat = Math.round(Math.min(100, base + score + bonus));
    c.priceTier  = c.budget[0] <= 50 ? 'low' : c.budget[0] <= 80 ? 'mid' : 'high';
    const r = Number(c.rating);
    c.ratingTier = r >= 4.5 ? 'top' : r >= 4.0 ? 'good' : 'basic';

    // 菜品类型按「丰富度」归类：招牌 ≥4 道 / 小吃、饮品 ≥2 道才算突出
    const kindCount = c.dishes.reduce((m, d) => {
      const k = d.kind || '招牌';
      m[k] = (m[k] || 0) + 1;
      return m;
    }, {});
    c.richKinds = Object.keys(kindCount).filter(k =>
      kindCount[k] >= (k === '招牌' ? 4 : 2)
    );
  });

  /* 热度分档按名次切：前 20% 热门 / 20–50% 适中 / 其余小众。
     城市数量变化时固定分数线会失真，按名次切档更稳。 */
  [...cities].sort((a, b) => b.heat - a.heat).forEach((c, i) => {
    c.heatTier = i < cities.length * 0.2 ? 'hot' : i < cities.length * 0.5 ? 'warm' : 'cool';
  });
}

/* 全局容器：由 csv-loader.js 填充。用 var 而非 const，便于数据刷新时整体替换。 */
var CITIES = [];
var REGIONS = {};
var SHOPS = [];
var RANKING = [];
