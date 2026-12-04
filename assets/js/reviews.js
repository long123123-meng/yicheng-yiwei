/* ==========================================================================
   一城一味 · 菜品四级口味评分
   - 1 踩雷 / 2 一般 / 3 好吃 / 4 必吃
   - 云端共享：所有人看到同一份统计（dish_vote_stats 视图）
   - 匿名投票：每台设备生成一个随机标识，一菜一票，可改票
   - 不要求登录：这是公开的口味投票，不涉及用户私有数据
   ========================================================================== */
(function (global) {
  'use strict';

  const ENDPOINT = 'https://yicheng-yiwei.app.workbuddy.host';
  const PUBLISHABLE_KEY = 'wbpk_PH3T4DiQWfoqP3J9raqK3n_QEISn70pV6O4sBW1ViVI0Q6aSFACiHLh';
  const OAUTH_RELAY = 'https://www.workbuddy.cn/v2/as/genie-baas/oauth';

  let cloud = null;
  let ready = false;

  /* 设备标识：本地随机 UUID，不涉及个人信息 */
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
    if (!global.WorkBuddyCloud || !global.WorkBuddyCloud.createWorkBuddyCloud) return false;
    try {
      cloud = global.WorkBuddyCloud.createWorkBuddyCloud({
        endpoint: ENDPOINT,
        oauthRelayBaseUrl: OAUTH_RELAY,
        publishableKey: PUBLISHABLE_KEY,
      });
      ready = !!cloud && !!cloud.database;
      return ready;
    } catch (e) {
      return false;
    }
  }

  /* 读取某城所有菜品的四级评分统计 */
  async function fetchStats(cityId) {
    if (!ready) return {};
    const { data, error } = await cloud.database
      .from('dish_vote_stats')
      .select('dish_name, level1, level2, level3, level4, total, avg_score')
      .eq('city_id', cityId);
    if (error) throw error;
    const map = {};
    (data || []).forEach(r => {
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

  /* 读取本机已投的票：每人每菜以最新一票为准 */
  async function fetchMyVotes(cityId) {
    if (!ready) return {};
    const { data, error } = await cloud.database
      .from('dish_votes')
      .select('dish_name, vote, created_at')
      .eq('city_id', cityId)
      .eq('voter_key', VOTER_KEY)
      .order('created_at', { ascending: false });
    if (error) throw error;
    const mine = {};
    (data || []).forEach(r => { if (!(r.dish_name in mine)) mine[r.dish_name] = +r.vote; });
    return mine;
  }

  /* 投票：追加一条记录，聚合视图自动按最新一票统计 */
  async function castVote(cityId, dishName, vote) {
    if (!ready) throw new Error('评价服务未就绪');
    const v = Number(vote);
    if (![1, 2, 3, 4].includes(v)) throw new Error('无效的评价');
    const { error } = await cloud.database.from('dish_votes').insert({
      voter_key: VOTER_KEY,
      city_id: cityId,
      dish_name: dishName,
      vote: v,
    });
    if (error) throw error;
    return true;
  }

  global.DishReviews = {
    init: init,
    isReady: () => ready,
    fetchStats: fetchStats,
    fetchMyVotes: fetchMyVotes,
    castVote: castVote,
  };
})(window);
