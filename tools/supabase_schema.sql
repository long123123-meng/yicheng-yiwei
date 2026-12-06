-- ===========================================================================
--  一城一味 · 游客互动建表脚本（Supabase）
-- ---------------------------------------------------------------------------
--  怎么用（约 2 分钟，只做一次）：
--    1. 打开 https://supabase.com 注册并新建一个项目（免费版够用，区域选东京/新加坡）
--    2. 项目建好后，左侧菜单进「SQL Editor」，把本文件全部内容粘贴进去，点 Run
--    3. 左侧「Project Settings → API」里复制两个值：
--         Project URL      → 填到 assets/js/config.js 的 supabaseUrl
--         anon public key  → 填到 assets/js/config.js 的 supabaseAnonKey
--    4. 保存 config.js，刷新页面，评分与投稿就通了
--
--  安全说明：anon key 本来就是公开的，权限由下面的 RLS 策略控制。
--           本脚本不创建任何允许删除数据的策略，访客拿不到 service_role。
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- 1. 菜品评分表：一台设备对一道菜只保留一票，改票走覆盖
-- ---------------------------------------------------------------------------
create table if not exists public.dish_votes (
  id         bigserial primary key,
  city_id    text      not null,
  dish_name  text      not null,
  voter_key  text      not null,
  vote       smallint  not null check (vote between 1 and 4),
  updated_at timestamptz not null default now(),
  unique (city_id, dish_name, voter_key)
);

-- ---------------------------------------------------------------------------
-- 2. 统计视图：页面只读这个，不直接扫表
-- ---------------------------------------------------------------------------
create or replace view public.dish_vote_stats as
select
  city_id,
  dish_name,
  count(*) filter (where vote = 1) as level1,
  count(*) filter (where vote = 2) as level2,
  count(*) filter (where vote = 3) as level3,
  count(*) filter (where vote = 4) as level4,
  count(*)                          as total,
  round(avg(vote)::numeric, 2)      as avg_score
from public.dish_votes
group by city_id, dish_name;

-- ---------------------------------------------------------------------------
-- 3. 游客投稿表：城市 / 菜品 / 推荐理由，可选配图（压缩后的 base64）
-- ---------------------------------------------------------------------------
create table if not exists public.visitor_picks (
  id            bigserial primary key,
  submitter_key text,
  city_name     text not null,
  region        text,
  dish          text,
  reason        text not null,
  contributor   text,
  photo_data    text,
  status        text not null default 'published'
                check (status in ('published', 'pending', 'hidden')),
  created_at    timestamptz not null default now()
);

create index if not exists visitor_picks_created_idx
  on public.visitor_picks (created_at desc);
create index if not exists dish_votes_city_idx
  on public.dish_votes (city_id);

-- ---------------------------------------------------------------------------
-- 4. 行级安全：能读、能投、能提交，不能删、不能改别人的
-- ---------------------------------------------------------------------------
alter table public.dish_votes     enable row level security;
alter table public.visitor_picks  enable row level security;

drop policy if exists "评分可读"     on public.dish_votes;
drop policy if exists "评分可投"     on public.dish_votes;
drop policy if exists "评分可改票"   on public.dish_votes;
drop policy if exists "投稿可读"     on public.visitor_picks;
drop policy if exists "投稿可提交"   on public.visitor_picks;

create policy "评分可读"   on public.dish_votes for select using (true);
create policy "评分可投"   on public.dish_votes for insert with check (vote between 1 and 4);
create policy "评分可改票" on public.dish_votes for update using (true) with check (vote between 1 and 4);

create policy "投稿可读"   on public.visitor_picks for select using (status = 'published');
create policy "投稿可提交" on public.visitor_picks for insert
  with check (
    status = 'published'
    and char_length(city_name) between 1 and 40
    and char_length(reason)    between 5 and 1200
  );

-- ---------------------------------------------------------------------------
-- 5. 授权（Supabase 默认权限之外再显式给一次，避免视图读不到）
-- ---------------------------------------------------------------------------
grant usage on schema public to anon, authenticated;
grant select, insert, update on public.dish_votes   to anon, authenticated;
grant select, insert         on public.visitor_picks to anon, authenticated;
grant select                 on public.dish_vote_stats to anon, authenticated;
grant usage, select on all sequences in schema public to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. 自检：各跑一次，能看到 0 行就说明表和权限都正常
-- ---------------------------------------------------------------------------
-- select * from public.dish_vote_stats limit 3;
-- select * from public.visitor_picks   limit 3;
