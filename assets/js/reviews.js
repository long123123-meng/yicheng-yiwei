/* ==========================================================================
   一城一味 · 菜品四级口味评分（Supabase 共享存储）
   - 1 踩雷 / 2 一般 / 3 好吃 / 4 必吃
   - 所有人看到同一份统计：读 dish_vote_stats 视图
   - 匿名投票：每台设备生成一个随机标识，一菜一票、可改票
   - 不要求登录：这是公开的口味投票，不涉及用户私有数据
   - 零依赖：直接走 Supabase 的 REST 接口，不加载任何 SDK
   ========================================================================== */
(function (global) {
  'use strict';

  const CFG = global.APP_CONFIG || {};
  const BASE = String(CFG.supabaseUrl || '').replace(/\/+$/, '');
  const KEY  = CFG.supabaseAnonKey || '';
  const T_VOTES = CFG.voteTable || 'dish_votes';
  const V_STATS = CFG.voteView || 'dish_vote_stats';

  let ready = false;

  /* 设备标识：本地随机 UUID，不涉及个人信息，只用于「一菜一票」去重 */
  const VOTER_KEY = (function () {
    try {
      let k = localStorage.getItem('ycwy_voter');
      if (!k) {
        k = 'v_' + (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now());
        localStorage.setItem('ycwy_voter', k);
      }
      return k;
    } catch (e) {
      return 'v_' + Math.random().toString(36).slice(2) + Date.now();
    }
  })();

  function init() {
    ready = !!(BASE && KEY);
    return ready;
  }

  /* ------------------------------------------------------------------
     认证头：兼容两代密钥
     - 旧版 anon key 是 JWT（eyJ…），apikey 与 Authorization 两个头都发
     - 新版 publishable key（sb_publishable_…）不是 JWT，只走 apikey 头，
       否则网关会把它当 JWT 解析失败，返回 401 Invalid JWT
  ------------------------------------------------------------------ */
  function authHeaders(key) {
    const h = { apikey: key };
    if (/^eyJ/.test(key)) h.Authorization = 'Bearer ' + key;
    return h;
  }

  /* ------------------------------------------------------------------
     REST 请求：PostgREST 的路径就是「表名 + 查询串」
  ------------------------------------------------------------------ */
  async function rest(path, { method = 'GET', body = null, prefer = '' } = {}) {
    const headers = Object.assign({
      'Content-Type': 'application/json',
    }, authHeaders(KEY));
    if (prefer) headers.Prefer = prefer;

    const res = await fetch(BASE + '/rest/v1/' + path, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });

    if (!res.ok) {
      let msg = res.status + ' ' + res.statusText;
      try {
        const j = await res.json();
        if (j && (j.message || j.hint)) msg = j.message || j.hint;
      } catch (e) { /* 非 JSON 错误体，用状态码 */ }
      throw new Error(msg);
    }
    if (method === 'POST' || method === 'PATCH' || method === 'DELETE') {
      return true;   // 写操作不取回内容
    }
    return res.json();
  }

  const eq = v => 'eq.' + encodeURIComponent(String(v));

  /* ------------------------------------------------------------------
     读取某城所有菜品的四级评分统计
  ------------------------------------------------------------------ */
  async function fetchStats(cityId) {
    if (!ready) return {};
    const q = 'city_id=' + eq(cityId) +
      '&select=dish_name,level1,level2,level3,level4,total,avg_score';
    const rows = await rest(V_STATS + '?' + q);
    const map = {};
    (rows || []).forEach(r => {
      map[r.dish_name] = {
        1: +r.level1 || 0,
        2: +r.level2 || 0,
        3: +r.level3 || 0,
        4: +r.level4 || 0,
        total: +r.total || 0,
        avg: +r.avg_score || 0,
      };
    });
    return map;
  }

  /* 读取本机已投的票 */
  async function fetchMyVotes(cityId) {
    if (!ready) return {};
    const q = 'city_id=' + eq(cityId) +
      '&voter_key=' + eq(VOTER_KEY) +
      '&select=dish_name,vote&order=updated_at.desc';
    const rows = await rest(T_VOTES + '?' + q);
    const mine = {};
    (rows || []).forEach(r => { if (!(r.dish_name in mine)) mine[r.dish_name] = +r.vote; });
    return mine;
  }

  /* ------------------------------------------------------------------
     投票：同一设备同一道菜只保留一票（改票走 upsert 覆盖）
  ------------------------------------------------------------------ */
  async function castVote(cityId, dishName, vote) {
    if (!ready) throw new Error('评分服务未开启');
    const v = Number(vote);
    if (![1, 2, 3, 4].includes(v)) throw new Error('无效的评价');

    await rest(T_VOTES + '?on_conflict=city_id,dish_name,voter_key', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=minimal',
      body: {
        voter_key: VOTER_KEY,
        city_id: cityId,
        dish_name: dishName,
        vote: v,
        updated_at: new Date().toISOString(),
      },
    });
    return true;
  }

  global.DishReviews = {
    init,
    isReady: () => ready,
    fetchStats,
    fetchMyVotes,
    castVote,
    voterKey: () => VOTER_KEY,
  };
})(window);
