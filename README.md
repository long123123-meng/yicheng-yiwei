# 一城一味 · 城市旅游美食大全

按「城市 → 菜品 → 店铺」三层组织的中国地方美食图谱。收录 **53 座城市、378 道地方菜、231 家可核实门店**，从一道菜直接找到吃它的店、地址和导航。

- **在线访问**：<https://long123123-meng.github.io/yicheng-yiwei/>
- **仓库地址**：<https://github.com/long123123-meng/yicheng-yiwei>
- **运行说明（提交文档）**：[`提交材料/一城一味-运行说明.docx`](提交材料/一城一味-运行说明.docx)
- **部署方式**：GitHub Pages，`main` 分支根目录直接发布，无构建步骤

---

## 一、功能

| 页面 | 文件 | 内容 |
|---|---|---|
| 第 1 页 首页 | `index.html` | 53 张城市卡片、搜索与多维筛选、热吃榜、美食跑马灯、游客推荐城市 |
| 第 2 页 城市详情 | `city.html?id=<cityId>` | 城市定位、五维评分、口味坐标、每道菜的图片/价格/吃法、避坑档案、本地人 tips |
| 第 3 页 去哪吃 | `shops.html?id=<cityId>[&dish=<菜名>]` | 按菜品聚合门店，含地址、商圈、参考价、高德/百度直达导航 |

细节能力：

- **筛选状态可分享**：搜索词、地区、辣度、人均、品类、评分都写进 URL（`?q=&region=&heat=&price=&kind=&rating=`），复制链接或刷新都能还原。
- **菜品级深链**：从首页热吃榜点「麻辣兔头」，直达这道菜的店铺清单，并高亮回链。
- **导航可点**：高德按「菜名 + 城市」搜索，百度按目的地规划路线（授权定位则从当前位置出发）。
- **移动优先**：卡片、筛选、店铺列表均为响应式，手机上单手可操作。
- **可访问性**：语义化标签、`skip-link` 跳主内容、`:focus-visible` 焦点环、评分按钮带 `aria-label` / `aria-pressed`、回顶按钮。

## 二、技术栈

原生技术栈，**无框架、无构建、无 npm 依赖**：

- HTML5 + CSS3（自定义属性、`clamp()` 流式排版）
- 原生 JavaScript（ES6+，按页面引入，无模块打包）
- 数据集中在 `assets/js/data.js`，页面按 URL 参数动态渲染
- 图片 **WebP 优先 + JPG 兜底**（`<img src="x.webp" data-jpg="x.jpg" onerror=回退>`）
- 第三方依赖仅一个：自托管的 `workbuddy-cloud-sdk`（评分与投稿用，见「已知限制」）

## 三、目录结构

```
.
├── index.html                 首页
├── city.html                  城市详情页
├── shops.html                 去哪吃（店铺清单）
├── robots.txt                 爬虫协议
├── sitemap.xml                站点地图（75 条 URL）
├── .nojekyll                  让 GitHub Pages 跳过 Jekyll 处理
├── .gitattributes             统一 LF 换行、图片按二进制处理
├── assets/
│   ├── css/style.css          全站样式
│   ├── js/
│   │   ├── data.js            全部内容数据：CITIES / SHOPS / REGIONS / RANKING / SCORE_RUBRIC
│   │   ├── app.js             首页渲染、搜索筛选、URL 状态同步、跑马灯
│   │   ├── city.js            详情页 / 店铺页渲染、分享信息、面包屑结构化数据
│   │   ├── flavor.js          口味坐标与避坑档案数据
│   │   ├── reviews.js         菜品四级评分（云端）
│   │   ├── recommend.js       游客推荐城市投稿（云端）
│   │   └── vendor/            自托管 SDK（workbuddy-cloud-sdk.js）
│   └── img/
│       ├── cities/            城市封面 53 组（jpg + webp）
│       ├── dishes/            菜品图 378 组（jpg + webp）
│       └── shops/             门店示意图 21 组（jpg + webp）
└── tools/
    ├── build_webp.py          批量生成 WebP
    ├── fetch_photos.py        抓取城市封面
    ├── fetch_dishes.py        抓取菜品图
    ├── so360.py               图片检索辅助
    ├── set_site_url.py        切换站点对外域名
    └── deploy_github.sh       GitHub Pages 一键部署
```

全部图片已提交进仓库：**904 个文件、约 60MB**，克隆下来即可离线运行，不依赖任何图床。

## 四、本地运行（运行说明）

不需要安装依赖，任选一种：

**方式 1：直接打开**
双击 `index.html` 即可浏览。`file://` 协议下 URL 同步会被 `try/catch` 跳过（`history.replaceState` 在本地文件会抛错），评分与投稿不可用，其余功能正常。

**方式 2：起一个静态服务器（推荐）**

```bash
cd 城市旅游美食大全
python -m http.server 8000
# 浏览器打开 http://localhost:8000/
```

任意静态服务器均可（`npx serve`、VS Code Live Server、Nginx 直接指向目录）。注意必须能从站点根路径访问到 `assets/`。

**方式 3：部署到 GitHub Pages**

见下一节。

## 五、部署（GitHub Pages）

本项目是纯静态站点，**不需要 GitHub Actions**：把 `main` 分支根目录作为发布源即可，`.nojekyll` 会让 Pages 跳过 Jekyll 处理。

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

推送后 Pages 重建约 **40–60 秒**，CDN 缓存约 5–10 分钟自然过期。

## 六、制作说明

### 6.1 内容口径

- **城市选取**：34 个省级行政区代表城市 + 江浙全部地级市 + 热门旅游城市（大理、丽江、敦煌、西双版纳、张家界等），共 53 座，按川渝 / 西北 / 岭南 / 江南 / 北方 / 西南 / 华中 / 东南 8 个风味区归类。
- **每城结构**：定位语、人均预算区间、必吃菜数量、五维评分、6–12 道代表菜、本地人吃法 tips。
- **菜品字段**：`name / price / unit / img / note`，价格是**参考人均或单价**，不是某家店的报价。
- **店铺字段**：`id / cityId / name / address / district / dishes / note / img / source`。`source` 保存了该店信息的公开来源（媒体报道、百科、公众号），地址要求能核对到门牌；核不实的店宁可不收。
- **城市评分**：五维加权，权重公开在 `SCORE_RUBRIC`——代表性与辨识度 30%、口碑稳定性 25%、性价比 20%、体验完整度 15%、游客友好度 10%，保留一位小数。
- **菜品评分**：四级口味（1 踩雷 / 2 一般 / 3 好吃 / 4 必吃），一菜一票、可改票，统计走云端共用一份。
- **热吃榜**：`RANKING` 记录 5 条「菜 + 城 + 上榜理由 + 热度」，首页卡片排序会叠加 `RANK_BONUS` 加成。

### 6.2 图片规范

- 城市封面与菜品图统一 4:3；JPG 原图**全部保留**作为兜底，WebP 作首选（渐进增强，老浏览器自动回退）。
- `tools/build_webp.py`：城市封面压到 840px 宽 / q78，菜品压到 640px 宽 / q76，`method=6`；全站图片由 42MB 降到 18MB。
- 所有 `<img>` 写死 `width` / `height` 消除布局抖动（CLS），列表图加 `loading="lazy"`，首屏封面加 `fetchpriority="high"`。
- 门店图为**城市示意图**，不是店铺实景，页面已注明。

### 6.3 可访问性与 SEO

- 三页均有 `skip-link`、`<main>` 地标、`:focus-visible` 焦点样式、回顶按钮。
- 每页 `title` / `description` / `canonical` / `og:*` / `twitter:card` 动态生成；详情页附带 `BreadcrumbList` 结构化数据，首页附带 `WebSite + SearchAction`。
- `sitemap.xml` 覆盖首页 + 53 个城市页 + 有店铺的城市「去哪吃」页，共 75 条；`robots.txt` 指向 sitemap。

## 七、更新与维护

```bash
# 1. 改内容：城市/菜品/店铺都在 assets/js/data.js 里
# 2. 补图：放到 assets/img/cities|dishes|shops，命名与 id 对应
python tools/build_webp.py        # 生成 WebP（JPG 保留作兜底）
# 3. 本地确认
python -m http.server 8000
# 4. 提交并推送，Pages 自动重建
git add -A && git commit -m "更新内容" && git push
```

注意：**页面内容由 JS 渲染**，用 `curl` 只能拿到 HTML 骨架，验证渲染结果要看浏览器（或 `chrome --headless --dump-dom`）。

## 八、已知限制

1. **评分与投稿在 GitHub Pages 下不可用**。这两个功能依赖 `https://yicheng-yiwei.app.workbuddy.host` 的云端接口，该后端未对 `github.io` 来源返回 CORS 头，浏览器会拦掉预检请求。当前降级行为：评分区显示「评价服务暂不可用」、按钮置灰，投稿按钮禁用，浏览与导航功能不受影响。要启用需后端放行该 origin，或加一层代理转发。
2. **门店信息可能过期**：地址整理自公开资料，存在迁址、停业、更名，出发前请以地图平台为准。
3. **图片版权**：图片用于菜品与城市展示，来源散落在各 `source` 字段与图片目录，如需商用请自行确认授权。

## 九、说明

本项目为个人作品，代码可自由阅读、学习与参考；文中菜品描述与城市评价为编辑主观整理，不构成消费建议，也不接任何商家推广。
