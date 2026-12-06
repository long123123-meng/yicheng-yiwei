# 一城一味 · 城市旅游美食大全

按「城市 → 菜品 → 店铺」三层组织的中国地方美食图谱。收录 **53 座城市、378 道地方菜、231 家可核实门店**，从一道菜直接找到吃它的店、地址和导航。

- **在线访问**：<https://long123123-meng.github.io/yicheng-yiwei/>
- **仓库地址**：<https://github.com/long123123-meng/yicheng-yiwei>
- **运行说明（提交文档）**：[`提交材料/一城一味-运行说明.docx`](提交材料/一城一味-运行说明.docx)
- **部署方式**：GitHub Pages，`main` 分支根目录直接发布，无构建步骤

---

## 一、这个版本做了什么

相比早期的静态版，这一版把内容与代码彻底分开，并加入了游客互动：

| 变化 | 说明 |
|---|---|
| **内容全部来自 CSV** | 城市、菜品、门店、风味区、热吃榜都在 `assets/data/*.csv`，页面不写死任何一条内容。用 Excel 就能改。 |
| **改完自动生效** | 页面每 60 秒探测一次 CSV，内容变了就重新渲染并提示「内容已更新」，不用手动刷新、不用改代码 |
| **游客互动（真共享）** | 游客给菜品打分、投稿推荐城市，所有人看到同一份数据。存储用 Supabase，零 SDK 依赖，直接走 REST 接口 |
| **可安装到桌面** | 支持「添加到主屏幕」，像 App 一样独立打开；断网也能看已缓存的页面 |

## 二、功能

| 页面 | 文件 | 内容 |
|---|---|---|
| 第 1 页 首页 | `index.html` | 城市卡片、搜索与多维筛选、热吃榜、美食跑马灯、游客推荐城市 |
| 第 2 页 城市详情 | `city.html?id=<cityId>` | 城市定位、五维评分、口味坐标、每道菜的图片/价格/吃法、避坑档案、菜品评分 |
| 第 3 页 去哪吃 | `shops.html?id=<cityId>[&dish=<菜名>]` | 按菜品聚合门店，含地址、商圈、参考价、高德/百度直达导航 |

细节能力：

- **筛选状态可分享**：搜索词、地区、辣度、人均、品类、评分都写进 URL（`?q=&region=&heat=&price=&kind=&rating=`），复制链接或刷新都能还原。数据刷新后筛选条件保持不变。
- **菜品级深链**：从首页热吃榜点「麻辣兔头」，直达这道菜的店铺清单，并高亮回链。
- **导航可点**：高德按「菜名 + 城市」搜索，百度按目的地规划路线（授权定位则从当前位置出发）。
- **四级口味评分**：一道菜一票、可改票，统计由所有访客共用一份。
- **游客投稿**：推荐自己的小城与菜，配一张照片，提交后即出现在首页推荐区。
- **移动优先**：卡片、筛选、店铺列表均为响应式，手机上单手可操作。
- **可访问性**：语义化标签、`skip-link` 跳主内容、`:focus-visible` 焦点环、评分按钮带 `aria-label` / `aria-pressed`、回顶按钮。

## 三、技术栈

原生技术栈，**无框架、无构建、无运行时依赖**：

- HTML5 + CSS3（自定义属性、`clamp()` 流式排版）
- 原生 JavaScript（ES6+，按页面引入，无模块打包）
- **数据层**：`assets/data/*.csv` → `csv-loader.js` 解析 → 组装成 `CITIES / SHOPS / REGIONS / RANKING`
- **互动层**：Supabase 的 PostgREST 接口，直接 `fetch`，不加载任何 SDK
- **PWA**：`manifest.webmanifest` + `sw.js`（页面离线、数据永不缓存）
- 图片 **WebP 优先 + JPG 兜底**（`<img src="x.webp" data-jpg="x.jpg" onerror=回退>`）

## 四、目录结构

```
.
├── index.html                 首页
├── city.html                  城市详情页
├── shops.html                 去哪吃（店铺清单）
├── manifest.webmanifest       PWA 清单（名称、图标、启动方式）
├── sw.js                      Service Worker（离线壳 + 数据不缓存）
├── robots.txt / sitemap.xml   爬虫协议与站点地图
├── .nojekyll                  让 GitHub Pages 跳过 Jekyll 处理
├── assets/
│   ├── data/                  ★ 内容都在这里，改这些 CSV 就够了
│   │   ├── cities.csv         城市：一行一座，含定位语、预算、五维评分、封面
│   │   ├── dishes.csv         菜品：一行一道，用 city_id 关联城市
│   │   ├── shops.csv          门店：一行一家，dishes 列用 | 分隔多道菜
│   │   ├── regions.csv        风味区 id → 中文名
│   │   └── ranking.csv        热吃榜
│   ├── css/style.css          全站样式
│   ├── icons/                 PWA 图标（192 / 512 / maskable）
│   ├── img/
│   │   ├── cities/            城市封面 53 组（jpg + webp）
│   │   ├── dishes/            菜品图 378 组（jpg + webp）
│   │   └── shops/             门店示意图 21 组（jpg + webp）
│   └── js/
│       ├── data.js            评分口径、派生字段计算、全局容器（不含内容）
│       ├── csv-loader.js      读 CSV、解析、60 秒轮询、变化广播
│       ├── config.js          ★ Supabase 的两个公开配置（评分/投稿用）
│       ├── app.js             首页渲染、筛选、地址栏同步
│       ├── city.js            详情页 / 店铺页渲染、分享信息、面包屑
│       ├── flavor.js          口味坐标与避坑档案数据
│       ├── reviews.js         菜品四级评分（Supabase）
│       └── recommend.js       游客投稿（Supabase）
└── tools/
    ├── check_data.js          ★ 改完 CSV 跑一次，检查引用与图片是否对得上
    ├── supabase_schema.sql    ★ 互动功能的建表脚本
    ├── export_csv.js          一次性迁移工具（从旧 data.js 导出 CSV）
    ├── build_webp.py          批量生成 WebP
    ├── make_icons.py          生成 PWA 图标
    ├── fetch_photos.py        抓取城市封面
    ├── fetch_dishes.py        抓取菜品图
    ├── so360.py               图片检索辅助
    ├── set_site_url.py        切换站点对外域名
    └── deploy_github.sh       GitHub Pages 一键部署
```

图片已全部提交进仓库（904 个文件、约 60MB），克隆下来即可离线运行，不依赖图床。

## 五、本地运行（运行说明）

**必须先起一个静态服务器。** 数据是运行时用 `fetch` 读 CSV 的，浏览器在 `file://` 协议下禁止读取本地文件，双击 `index.html` 会看到「数据加载失败」的提示条。

```bash
cd 城市旅游美食大全
python -m http.server 8000
# 浏览器打开 http://localhost:8000/
```

任意静态服务器均可（`npx serve`、VS Code Live Server、Nginx 指向目录）。必须从仓库根目录启动，否则 `assets/data/` 会 404。

调试轮询可以临时加快探测频率：`http://localhost:8000/?poll=3000`（默认 60000 毫秒，下限 2000）。

## 六、内容维护：改 CSV

这是这一版的核心。日常更新内容只需要改 CSV，不用碰代码。

### 6.1 三张主表

**`cities.csv`** —— 一行一座城市

| 列 | 说明 |
|---|---|
| `id` | 城市标识，英文小写，用于页面 URL（`city.html?id=chengdu`） |
| `name` / `char` / `en` | 中文名、卡片水印字、英文名 |
| `region` | 风味区 id，必须在 `regions.csv` 里存在 |
| `cuisine` | 菜系，如「川菜」 |
| `tagline` | 一句话定位语 |
| `budget_min` / `budget_max` | 人均预算区间（元） |
| `score1`–`score5` | 五维评分原始分（1–5），总分由权重自动算 |
| `badge` | 卡片角标，如「辣味之都」 |
| `c1` / `c2` | 卡片渐变起始/结束色 |
| `cover` | 封面图路径，如 `assets/img/cities/chengdu.jpg` |
| `tips` | 本地人吃法，多条用 `|` 分隔 |

**`dishes.csv`** —— 一行一道菜

| 列 | 说明 |
|---|---|
| `city_id` | 属于哪座城市，对应 `cities.csv` 的 `id` |
| `name` | 菜名 |
| `price` / `unit` | 参考价与计价单位（人 / 份 / 个 / 碗） |
| `kind` | 招牌 / 小吃 / 饮品，留空按「招牌」处理 |
| `img` | 图片路径 |
| `note` | 一句话吃法 |

**`shops.csv`** —— 一行一家门店

| 列 | 说明 |
|---|---|
| `id` | 门店唯一标识 |
| `city_id` | 所属城市 |
| `name` / `address` / `district` | 店名、地址、商圈 |
| `dishes` | 这家店能做哪些菜，多道用 `|` 分隔 |
| `note` | 一句话说明 |
| `img` | 门店示意图 |
| `source` | 信息来源链接（便于核对与更新） |

### 6.2 改完的流程

```bash
# 1. 用 Excel 或任意文本编辑器改 assets/data/*.csv
#    Excel 保存时选「CSV UTF-8（逗号分隔）」，否则中文会乱码
# 2. 校验：检查城市/菜品/门店的引用关系、图片是否存在
node tools/check_data.js
# 3. 推送，页面 1–2 分钟内自动更新
git add -A && git commit -m "更新内容" && git push
```

生效时间的构成：Pages 重建约 40–60 秒，页面下一次轮询最多再等 60 秒。

### 6.3 三条容易踩的坑

1. **必须以 UTF-8 保存**。Excel 默认的「CSV（逗号分隔）」是 GBK，存出来页面会显示乱码。选「CSV UTF-8」。
2. **多值列用 `|` 分隔**，不要用逗号 —— 逗号是 CSV 的分隔符，`tips` 或 `dishes` 里用逗号会被拆成两列。
3. **字段里有英文逗号或引号时**，Excel 会自动加双引号包裹，这是正确的，不用手动删。

## 七、游客互动（Supabase）

评分与投稿需要一个云端存储。**未配置时页面会优雅降级**：评分区显示「评价服务暂不可用」、按钮置灰，投稿按钮禁用，浏览、筛选、导航全部正常。

### 7.1 配置步骤（约 3 分钟，只做一次）

1. 打开 <https://supabase.com> 注册，新建一个项目（免费版够用，区域选 Tokyo 或 Singapore 延迟较低）。
2. 项目建好后，左侧进 **SQL Editor**，把 `tools/supabase_schema.sql` 全部内容粘贴进去，点 Run。
3. 左侧 **Project Settings → API**，复制两个值：
   - `Project URL` → 填到 `assets/js/config.js` 的 `supabaseUrl`
   - `anon public` → 填到 `assets/js/config.js` 的 `supabaseAnonKey`
4. 保存 `config.js`，刷新页面即生效。

```js
// assets/js/config.js
window.APP_CONFIG = {
  supabaseUrl: 'https://xxxxxxxx.supabase.co',
  supabaseAnonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9....',
  voteTable: 'dish_votes',
  voteView: 'dish_vote_stats',
  pickTable: 'visitor_picks',
};
```

### 7.2 表结构

| 表 / 视图 | 用途 |
|---|---|
| `dish_votes` | 评分原始票：`city_id + dish_name + voter_key` 唯一，改票覆盖 |
| `dish_vote_stats` | 统计视图：按城市/菜品聚合各级票数与平均分，页面只读这个 |
| `visitor_picks` | 游客投稿：城市、菜品、理由、昵称、照片（压缩后的 base64）、状态 |

**权限设计**：`anon key` 是公开密钥，真正的控制来自 RLS —— 访客只能读、只能投自己那一票、只能提交投稿，**没有任何删除权限**。建表脚本里已配好，不需要额外操作。

## 八、部署（GitHub Pages）

纯静态站点，**不需要 GitHub Actions**：把 `main` 分支根目录作为发布源即可，`.nojekyll` 会让 Pages 跳过 Jekyll 处理。

一键脚本（自动建仓 → 切换站点域名 → 推送 → 开启 Pages → 轮询构建 → HTTP 核验）：

```bash
GITHUB_TOKEN=ghp_xxx bash tools/deploy_github.sh
# 可选：REPO_NAME=my-repo GITHUB_OWNER=someone
```

token 需要 `repo` 权限（classic PAT 勾选 `repo`；fine-grained 需 Contents / Administration / Pages 的读写权限）。

更换仓库名或迁移域名时，用脚本统一改对外地址（canonical / og / JSON-LD / sitemap / robots / 分享链接，共 84 处）：

```bash
python tools/set_site_url.py --to https://<user>.github.io/<repo>
```

推送后 Pages 重建约 **40–60 秒**。

## 九、制作说明

### 9.1 内容口径

- **城市选取**：34 个省级行政区代表城市 + 江浙全部地级市 + 热门旅游城市（大理、丽江、敦煌、西双版纳、张家界等），共 53 座，按 8 个风味区归类。
- **每城结构**：定位语、人均预算区间、五维评分、6–12 道代表菜、本地人吃法 tips。
- **菜品价格**是**参考人均或单价**，不是某家店的报价。
- **门店信息来源**：`source` 列保存该店信息的公开来源（媒体报道、百科、公众号），地址要求能核对到门牌；核不实的店宁可不收。
- **城市评分**：五维加权，权重公开在 `assets/js/data.js` 的 `SCORE_RUBRIC`——代表性与辨识度 30%、口碑稳定性 25%、性价比 20%、体验完整度 15%、游客友好度 10%，保留一位小数。
- **菜品评分**：四级口味（1 踩雷 / 2 一般 / 3 好吃 / 4 必吃），一菜一票、可改票，统计走云端共用一份。
- **热吃榜**：`ranking.csv` 记录「菜 + 城 + 上榜理由 + 热度」，首页排序会叠加 `RANK_BONUS` 加成。

### 9.2 图片规范

- 城市封面与菜品图统一 4:3；JPG 原图**全部保留**作为兜底，WebP 作首选。
- `tools/build_webp.py`：城市封面压到 840px 宽 / q78，菜品压到 640px 宽 / q76，`method=6`；全站图片由 42MB 降到 18MB。
- 所有 `<img>` 写死 `width` / `height` 消除布局抖动（CLS），列表图加 `loading="lazy"`，首屏封面加 `fetchpriority="high"`。
- 门店图为**城市示意图**，不是店铺实景，页面已注明。

### 9.3 可访问性与 SEO

- 三页均有 `skip-link`、`<main>` 地标、`:focus-visible` 焦点样式、回顶按钮。
- 每页 `title` / `description` / `canonical` / `og:*` / `twitter:card` 动态生成；详情页附带 `BreadcrumbList` 结构化数据，首页附带 `WebSite + SearchAction`。
- `sitemap.xml` 覆盖首页 + 53 个城市页 + 有店铺的城市「去哪吃」页，共 75 条；`robots.txt` 指向 sitemap。

### 9.4 热更新的实现方式

- `csv-loader.js` 每 60 秒并发拉取 5 个 CSV，请求带 `?v=<时间戳>` 绕过 CDN 缓存。
- 拉回来的文本用 FNV-1a 算一个指纹，与上一轮相同就什么都不做；不同才重新组装并派发 `data:changed`。
- 首页收到事件后只重跑渲染函数、不动事件绑定（否则一次点击会触发多次），筛选状态保存在 `state` 里不重置。
- 详情页收到事件后重渲染并恢复原滚动位置，避免打断阅读。
- 页面切到后台时暂停轮询，切回来立刻补一次。

## 十、已知限制

1. **互动依赖 Supabase**：未配置时评分/投稿不可用（降级为只读）。配置后跨域、免登录、可改票都正常。
2. **门店信息可能过期**：地址整理自公开资料，存在迁址、停业、更名，出发前请以地图平台为准。
3. **图片版权**：图片用于菜品与城市展示，来源散落在各 `source` 字段与图片目录，如需商用请自行确认授权。
4. **`github.io` 在部分国内网络下不可达**：这是网络层面的问题，站点本身正常。可换网络或用自有域名 + CDN。
5. **CSV 规模**：几百到两三千行没问题；上万行建议改成分表加载或上数据库，否则首屏要下载整份数据。

## 十一、说明

本项目为个人作品，代码可自由阅读、学习与参考；文中菜品描述与城市评价为编辑主观整理，不构成消费建议，也不接任何商家推广。
