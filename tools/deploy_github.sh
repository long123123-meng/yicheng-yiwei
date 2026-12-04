#!/usr/bin/env bash
# 一城一味 · GitHub Pages 一键部署
#
# 用法：
#   GITHUB_TOKEN=ghp_xxx bash tools/deploy_github.sh
#   GITHUB_TOKEN=ghp_xxx REPO_NAME=my-repo GITHUB_OWNER=someone bash tools/deploy_github.sh
#
# 依赖：git、curl、python
# token 权限：classic PAT 勾选 repo 即可；fine-grained 需要
#   Contents: Read and write、Administration: Read and write、Pages: Read and write
#
# 做四件事：
#   1. 校验 token、拿到用户名
#   2. 建仓（已存在则复用）
#   3. 把站点对外地址切到 Pages 域名并提交
#   4. 推送 + 开启 Pages + 轮询到构建完成 + HTTP 核验
set -euo pipefail

REPO_NAME="${REPO_NAME:-yicheng-yiwei}"
TOKEN="${GITHUB_TOKEN:-}"
API="https://api.github.com"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

die() { echo "✗ $*" >&2; exit 1; }
ok()  { echo "✓ $*"; }

[ -n "$TOKEN" ] || die "缺少 GITHUB_TOKEN。用法：GITHUB_TOKEN=ghp_xxx bash tools/deploy_github.sh"
command -v git  >/dev/null || die "找不到 git"
command -v curl >/dev/null || die "找不到 curl"

# 本机若经 TLS 代理出网，证书吊销检查会失败；先带 --ssl-no-revoke，失败再退化重试
CURL_FALLBACK=0
http_curl() { # 输出 body + 最后一行状态码
  local out
  if [ "$CURL_FALLBACK" = "0" ]; then
    out="$(curl -sS --ssl-no-revoke -m 60 "$@" -w $'\n%{http_code}' 2>/dev/null)" || true
    if printf '%s' "$out" | tail -1 | grep -qE '^[0-9]{3}$'; then
      printf '%s' "$out"; return 0
    fi
    CURL_FALLBACK=1
    echo "  提示：curl 吊销检查失败，已自动降级" >&2
  fi
  curl -sS -m 60 --insecure "$@" -w $'\n%{http_code}'
}

api() { # api METHOD PATH [BODY]
  local method="$1" path="$2" body="${3:-}"
  if [ -n "$body" ]; then
    http_curl -X "$method" "$API$path" \
      -H "Authorization: Bearer $TOKEN" \
      -H "Accept: application/vnd.github+json" \
      -H "X-GitHub-Api-Version: 2022-11-28" \
      -d "$body"
  else
    http_curl -X "$method" "$API$path" \
      -H "Authorization: Bearer $TOKEN" \
      -H "Accept: application/vnd.github+json" \
      -H "X-GitHub-Api-Version: 2022-11-28"
  fi
}

jget() { # jget JSON "['key']"
  printf '%s' "$1" | python -c "import sys,json;d=json.load(sys.stdin);print(eval('d'+sys.argv[1]) or '')" "$2" 2>/dev/null || true
}

split() { # 把 "body\ncode" 拆到 BODY / CODE
  CODE="${1##*$'\n'}"; BODY="${1%$'\n'*}"
}

echo "站点目录：$ROOT"
cd "$ROOT"
git rev-parse --git-dir >/dev/null 2>&1 || die "当前目录不是 git 仓库"

# ---------- 1. 身份 ----------
split "$(api GET /user)"
[ "$CODE" = "200" ] || die "token 无效或无权限（HTTP $CODE）：$BODY"
OWNER="${GITHUB_OWNER:-$(jget "$BODY" "['login']")}"
[ -n "$OWNER" ] || die "无法获取用户名"
ok "账号：$OWNER"

# ---------- 2. 建仓 ----------
split "$(api POST /user/repos "{\"name\":\"$REPO_NAME\",\"description\":\"一城一味 · 中国城市旅游美食地图：53 座城市、378 道地方菜、231 家店铺\",\"private\":false,\"has_issues\":true,\"has_wiki\":false,\"has_projects\":false}")"
case "$CODE" in
  201) ok "仓库已创建：$OWNER/$REPO_NAME" ;;
  422) ok "仓库已存在，复用：$OWNER/$REPO_NAME" ;;
  *)   die "建仓失败（HTTP $CODE）：$BODY" ;;
esac

# ---------- 3. 站点对外地址切到 Pages 域名 ----------
PAGES_URL="https://$OWNER.github.io/$REPO_NAME"
if [ -f tools/set_site_url.py ]; then
  if python tools/set_site_url.py --to "$PAGES_URL"; then
    if ! git diff --quiet; then
      git add -A
      git commit -q -m "chore: 站点对外地址切换到 GitHub Pages（$PAGES_URL）"
      ok "已提交域名切换"
    fi
  fi
fi

# ---------- 4. 推送 ----------
branch="$(git branch --show-current)"
[ -n "$branch" ] || die "处于游离 HEAD，请先切回分支"
git remote remove origin 2>/dev/null || true
git remote add origin "https://github.com/$OWNER/$REPO_NAME.git"
REMOTE="https://x-access-token:$TOKEN@github.com/$OWNER/$REPO_NAME.git"

echo "推送 $branch（$(git rev-list --count HEAD) 个提交）..."
if git -c credential.helper= push "$REMOTE" "HEAD:refs/heads/$branch" --quiet 2>/tmp/push1.log; then
  ok "推送成功"
elif GIT_SSL_NO_VERIFY=true git -c credential.helper= push "$REMOTE" "HEAD:refs/heads/$branch" --quiet 2>/tmp/push2.log; then
  ok "推送成功（已跳过证书校验，适配本地 TLS 代理）"
else
  echo "--- 推送错误 ---" >&2
  tail -5 /tmp/push1.log /tmp/push2.log >&2 || true
  die "推送失败：检查 token 是否有 Contents 写权限"
fi

# ---------- 5. 开启 Pages ----------
SRC="{\"source\":{\"branch\":\"$branch\",\"path\":\"/\"}}"
split "$(api POST "/repos/$OWNER/$REPO_NAME/pages" "$SRC")"
if [ "$CODE" = "201" ]; then
  ok "GitHub Pages 已启用（$branch / 根目录）"
elif [ "$CODE" = "409" ] || [ "$CODE" = "422" ]; then
  split "$(api PUT "/repos/$OWNER/$REPO_NAME/pages" "$SRC")"
  case "$CODE" in
    204|200) ok "GitHub Pages 配置已更新" ;;
    *) echo "提示：Pages 配置更新返回 HTTP $CODE（稍后核验）" ;;
  esac
else
  echo "提示：Pages 启用返回 HTTP $CODE（$BODY），稍后核验"
fi

# ---------- 6. 等构建 ----------
printf '等待 Pages 构建'
STATUS=""
for _ in $(seq 1 40); do
  split "$(api GET "/repos/$OWNER/$REPO_NAME/pages")"
  STATUS="$(jget "$BODY" "['status']")"
  report="$(jget "$BODY" "['html_url']")"
  [ -n "$report" ] && PAGES_URL="$report"
  case "$STATUS" in
    built) echo; ok "构建完成"; break ;;
    errored) echo; die "构建失败，见 https://github.com/$OWNER/$REPO_NAME/actions" ;;
    *) printf '.'; sleep 10 ;;
  esac
done
echo

# ---------- 7. HTTP 核验 ----------
HTTP=""
for _ in $(seq 1 6); do
  HTTP="$(curl -sS --ssl-no-revoke -o /dev/null -w '%{http_code}' -L "$PAGES_URL" 2>/dev/null || curl -sS --insecure -o /dev/null -w '%{http_code}' -L "$PAGES_URL" 2>/dev/null || true)"
  [ "$HTTP" = "200" ] && break
  sleep 10
done

echo
echo "=================================================="
echo " 访问地址：$PAGES_URL"
echo " 仓库地址：https://github.com/$OWNER/$REPO_NAME"
echo " Pages 设置：https://github.com/$OWNER/$REPO_NAME/settings/pages"
echo " 首页 HTTP：$HTTP（状态：${STATUS:-unknown}）"
echo "=================================================="
[ "$HTTP" = "200" ] || echo "首次发布生效通常需要 1–3 分钟，稍后刷新即可。"
