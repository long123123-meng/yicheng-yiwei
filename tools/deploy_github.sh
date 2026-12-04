#!/usr/bin/env bash
# 一城一味 · GitHub Pages 一键部署
#
# 用法：
#   GITHUB_TOKEN=ghp_xxx bash tools/deploy_github.sh
#   GITHUB_TOKEN=ghp_xxx REPO_NAME=my-repo GITHUB_OWNER=someone bash tools/deploy_github.sh
#
# 依赖：git、curl、python（解析 JSON）
# token 需要 repo 权限（classic PAT 勾选 repo 即可；fine-grained 需要
# Contents: RW、Administration: RW、Pages: RW）
set -euo pipefail

REPO_NAME="${REPO_NAME:-yicheng-yiwei}"
TOKEN="${GITHUB_TOKEN:-}"
API="https://api.github.com"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SITE_DIR="$(basename "$ROOT")"   # 仅用于日志

die() { echo "✗ $*" >&2; exit 1; }
ok()  { echo "✓ $*"; }

[ -n "$TOKEN" ] || die "缺少 GITHUB_TOKEN。用法：GITHUB_TOKEN=ghp_xxx bash tools/deploy_github.sh"
command -v git  >/dev/null || die "找不到 git"
command -v curl >/dev/null || die "找不到 curl"

api() { # api METHOD PATH [BODY]
  local method="$1" path="$2" body="${3:-}"
  if [ -n "$body" ]; then
    curl -sS -X "$method" "$API$path" \
      -H "Authorization: Bearer $TOKEN" \
      -H "Accept: application/vnd.github+json" \
      -H "X-GitHub-Api-Version: 2022-11-28" \
      -d "$body" -w $'\n%{http_code}'
  else
    curl -sS -X "$method" "$API$path" \
      -H "Authorization: Bearer $TOKEN" \
      -H "Accept: application/vnd.github+json" \
      -H "X-GitHub-Api-Version: 2022-11-28" \
      -w $'\n%{http_code}'
  fi
}

# 返回 "body\nHTTP状态码"
jget() { # jget BODY PATH_EXPR
  printf '%s' "$1" | python -c "import sys,json;d=json.load(sys.stdin);print(eval('d'+sys.argv[1]) or '')" "$2" 2>/dev/null || true
}

echo "站点目录：$ROOT（$SITE_DIR）"

# ---------- 1. 身份 ----------
resp="$(api GET /user)"
code="${resp##*$'\n'}"; body="${resp%$'\n'*}"
[ "$code" = "200" ] || die "token 无效或无权限（HTTP $code）：$body"
OWNER="${GITHUB_OWNER:-$(jget "$body" "['login']")}"
[ -n "$OWNER" ] || die "无法获取用户名"
ok "账号：$OWNER"

# ---------- 2. 建仓 ----------
resp="$(api POST /user/repos "{\"name\":\"$REPO_NAME\",\"description\":\"一城一味 · 中国城市旅游美食地图：53 座城市、378 道地方菜、231 家店铺\",\"private\":false,\"has_issues\":true,\"has_wiki\":false,\"has_projects\":false}")"
code="${resp##*$'\n'}"; body="${resp%$'\n'*}"
case "$code" in
  201) ok "仓库已创建：$OWNER/$REPO_NAME" ;;
  422) ok "仓库已存在，继续使用：$OWNER/$REPO_NAME" ;;
  *)   die "建仓失败（HTTP $code）：$body" ;;
esac

# ---------- 3. 把站点对外地址切到 Pages 域名 ----------
cd "$ROOT"
git rev-parse --git-dir >/dev/null 2>&1 || die "当前目录不是 git 仓库"
branch="$(git branch --show-current)"
[ -n "$branch" ] || die "处于游离 HEAD，请先切回分支"

PAGES_URL="https://$OWNER.github.io/$REPO_NAME"
if [ -f tools/set_site_url.py ]; then
  if python tools/set_site_url.py --to "$PAGES_URL"; then
    if ! git diff --quiet; then
      git add -A
      git commit -q -m "chore: 站点对外地址切换到 GitHub Pages（$PAGES_URL）"
      ok "已提交域名切换"
    fi
  else
    echo "提示：域名切换脚本未改动任何内容，继续"
  fi
fi

# ---------- 4. 推送 ----------
git remote remove origin 2>/dev/null || true
git remote add origin "https://github.com/$OWNER/$REPO_NAME.git"

echo "推送 $branch → origin ..."
git -c credential.helper= -c http.extraheader= \
    push "https://x-access-token:$TOKEN@github.com/$OWNER/$REPO_NAME.git" \
    "HEAD:refs/heads/$branch" --quiet || die "推送失败（检查 token 是否有 Contents 写权限）"
ok "代码已推送（$(git rev-list --count HEAD) 个提交）"

# ---------- 5. 开启 Pages ----------
src="{\"source\":{\"branch\":\"$branch\",\"path\":\"/\"}}"
resp="$(api POST "/repos/$OWNER/$REPO_NAME/pages" "$src")"
code="${resp##*$'\n'}"; body="${resp%$'\n'*}"
if [ "$code" = "201" ] || [ "$code" = "409" ] || [ "$code" = "422" ]; then
  # 已存在则更新配置
  resp2="$(api PUT "/repos/$OWNER/$REPO_NAME/pages" "$src")"
  code2="${resp2##*$'\n'}"; body2="${resp2%$'\n'*}"
  [ "$code2" = "204" ] || [ "$code2" = "200" ] || echo "提示：Pages 配置更新返回 HTTP $code2（可忽略，稍后核验）"
  ok "GitHub Pages 已启用（$branch / 根目录）"
else
  echo "提示：Pages 启用返回 HTTP $code（$body），稍后会核验访问状态"
fi

# ---------- 6. 等待构建并核验 ----------
url="https://$OWNER.github.io/$REPO_NAME/"
echo "等待 Pages 构建..."
for i in $(seq 1 40); do
  resp="$(api GET "/repos/$OWNER/$REPO_NAME/pages")"
  code="${resp##*$'\n'}"; body="${resp%$'\n'*}"
  status="$(jget "$body" "['status']")"
  report="$(jget "$body" "['html_url']")"
  [ -n "$report" ] && url="$report"
  case "$status" in
    built) ok "构建完成：$status"; break ;;
    errored) die "构建失败，请看 https://github.com/$OWNER/$REPO_NAME/actions" ;;
    *) printf '.'; sleep 10 ;;
  esac
done
echo

# ---------- 7. HTTP 核验 ----------
for attempt in 1 2 3 4 5 6; do
  http="$(curl -sS -o /dev/null -w '%{http_code}' -L "$url" || true)"
  [ "$http" = "200" ] && break
  sleep 10
done

echo
echo "==============================="
echo " 访问地址：$url"
echo " 仓库地址：https://github.com/$OWNER/$REPO_NAME"
echo " Pages 设置：https://github.com/$OWNER/$REPO_NAME/settings/pages"
echo " 首页 HTTP：$http"
echo "==============================="

if [ "$http" != "200" ]; then
  echo "首次访问可能仍在生效中（通常 1-3 分钟），请稍后刷新。"
fi
