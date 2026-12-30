#!/usr/bin/env bash
# نشر خدمة الطلبات — يحتاج CLOUDFLARE_API_TOKEN و PW_FILE (باسورد الداشبورد)
# CLOUDFLARE_ACCOUNT_ID اختياري: بيتجاب من الـ API لو مش موجود
set -euo pipefail
cd "$(dirname "$0")"
: "${CLOUDFLARE_API_TOKEN:?}"
: "${PW_FILE:?}"
API="https://api.cloudflare.com/client/v4"
AUTH=(-H "Authorization: Bearer $CLOUDFLARE_API_TOKEN")

echo "== 0) account id =="
if [ -z "${CLOUDFLARE_ACCOUNT_ID:-}" ]; then
  CLOUDFLARE_ACCOUNT_ID=$(curl -s --max-time 30 "${AUTH[@]}" "$API/accounts" \
    | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);const a=(j.result||[])[0];console.log(a?a.id:"")})')
fi
[ -n "$CLOUDFLARE_ACCOUNT_ID" ] || { echo "FATAL: no account id"; exit 1; }
export CLOUDFLARE_ACCOUNT_ID
export CI=true
echo "account=${CLOUDFLARE_ACCOUNT_ID:0:6}…"

echo "== 1) database =="
if ! npx wrangler d1 list --json 2>/dev/null | grep -q kahk_orders; then
  npx wrangler d1 create kahk_orders || true
fi
DB_ID=$(npx wrangler d1 list --json 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const a=JSON.parse(s);const r=(Array.isArray(a)?a:a.result||[]).find(x=>x.name==="kahk_orders");console.log(r?(r.uuid||r.id||""):"")}catch(e){console.log("")}})')
echo "db_id=${DB_ID}"
[ -n "$DB_ID" ] || { echo "FATAL: no database id"; exit 1; }
sed -i "s/^database_id = .*/database_id = \"$DB_ID\"/" wrangler.toml

echo "== 2) schema =="
npx wrangler d1 execute kahk_orders --remote --file=schema.sql

echo "== 3) workers.dev subdomain =="
SUB=$(curl -s --max-time 30 "${AUTH[@]}" "$API/accounts/$CLOUDFLARE_ACCOUNT_ID/workers/subdomain" \
  | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const j=JSON.parse(s);console.log((j.result&&j.result.subdomain)||"")}catch(e){console.log("")}})')
if [ -z "$SUB" ]; then
  for CAND in kahk-kahketna kahk-kahketna-eg kahk-orders-$RANDOM; do
    R=$(curl -s --max-time 30 -X PUT "${AUTH[@]}" -H "Content-Type: application/json" \
      -d "{\"subdomain\":\"$CAND\"}" "$API/accounts/$CLOUDFLARE_ACCOUNT_ID/workers/subdomain")
    echo "$R" | grep -q '"success":true' && { SUB="$CAND"; break; }
  done
fi
echo "subdomain=${SUB:-<none>}"

echo "== 4) deploy =="
npx wrangler deploy 2>&1 | tee /tmp/wr-deploy.log | tail -20
WORKER_URL=$(grep -oE 'https://[a-zA-Z0-9.-]+\.workers\.dev' /tmp/wr-deploy.log | head -1)
[ -n "$WORKER_URL" ] || { [ -n "$SUB" ] && WORKER_URL="https://kahk-orders.$SUB.workers.dev"; }
echo "worker_url=${WORKER_URL:-<unknown>}"

echo "== 5) secrets =="
cat "$PW_FILE" | npx wrangler secret put ADMIN_PASSWORD
head -c 32 /dev/urandom | base64 | tr -d '\n' | npx wrangler secret put SESSION_SECRET

echo "== 6) smoke test =="
sleep 5
curl -s -o /dev/null -w "admin_http=%{http_code}\n" --max-time 20 "${WORKER_URL}/admin"
curl -s -o /dev/null -w "api_http=%{http_code}\n" --max-time 20 "${WORKER_URL}/api/orders"

echo "== done =="
echo "WORKER_URL=$WORKER_URL"
