/* ==========================================================================
   互动服务配置
   --------------------------------------------------------------------------
   评分投票与游客投稿需要一份云端存储。这里填 Supabase 项目的两个公开值
   （Project URL 与 anon public key），填好保存后立即生效。

   为什么 anon key 可以放在前端：它是「公开可读密钥」，真正的权限由数据库的
   RLS（行级安全策略）控制 —— 建表脚本里已经限定「只能读、只能投自己那一票」，
   即使别人拿到 key 也删不了数据。

   留空时：评分区显示「评价服务未开启」，投稿按钮禁用，浏览、筛选、导航全部正常。
   ========================================================================== */
window.APP_CONFIG = {
  /* 例：https://abcdefghijkl.supabase.co（Project Settings → API → Project URL） */
  supabaseUrl: '',

  /* 例：eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9....（Project Settings → API → anon public） */
  supabaseAnonKey: '',

  /* 表名，与 tools/supabase_schema.sql 保持一致；改名的话两边都要改 */
  voteTable: 'dish_votes',
  voteView: 'dish_vote_stats',
  pickTable: 'visitor_picks',
};
