#!/bin/sh
set -e
echo "[SYNC ON] Building and deploying to Vercel production..."
npm run build
if ./node_modules/.bin/vercel whoami >/dev/null 2>&1; then
  ./node_modules/.bin/vercel --prod --yes
else
  echo "[SYNC ON] Vercel CLI 로그인이 필요합니다: npx vercel login 실행 후 자동 배포가 활성화됩니다."
fi
