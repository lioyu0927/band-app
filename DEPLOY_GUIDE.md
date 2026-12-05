# 합주실 대시보드 배포 가이드 (Vite + Supabase + Vercel)

Vite 프로덕션 번들(`npm run build` → `dist/`), 보안 헤더(`vercel.json`, `server.js`), 실시간 동기화(`supabase_schema.sql`) 설정이 모두 완료되어 있습니다.

---

## 1. Supabase DB 스키마 적용 (최초 1회)
1. [Supabase](https://supabase.com) 프로젝트 접속 → 왼쪽 메뉴 **SQL Editor** → **New query** 클릭
2. 이 폴더의 `supabase_schema.sql` 전체 내용을 복사해 붙여넣고 **Run** 클릭
   - 서버 목록(`servers`), 다중 기기 게스트 계정(`server_members`), 예약/조율/곡/소식/채팅/트래픽 테이블과 전체 Realtime 구독, 좋아요 원자적 RPC(`adjust_song_likes`), 보안 제약 조건이 한 번에 적용됩니다.
3. 다른 Supabase 프로젝트로 변경하려면 Vercel 환경변수(`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) 또는 `src/config/supabase.js`를 수정하세요. *(절대 `service_role` 키를 넣지 마세요)*

---

## 2. 로컬 실행 및 빌드
```bash
npm install
npm run dev      # 개발 서버 (Vite HMR)
npm run build    # 프로덕션 번들 생성 (dist/)
npm start        # 프로덕션 정적 서버 실행 (server.js)
```

---

## 3. Vercel 자동 배포
- 로컬에 `vercel` CLI가 devDependency로 설치되어 있으며, `.git/hooks/pre-push`와 [scripts/auto-deploy.sh](file:///Users/lio/개발/들불앱/scripts/auto-deploy.sh)가 연결되어 있어 `git push` 시 자동으로 빌드 및 Vercel 프로덕션 배포가 실행됩니다.
- 수동으로 즉시 배포하려면 `npm run deploy` (`vercel --prod --yes`)를 실행하세요. (최초 1회 `npx vercel login` 및 `npx vercel link` 필요)
- 엄격한 CSP(`script-src 'self'`), HSTS, `X-Frame-Options: DENY` 보안 헤더가 자동 적용됩니다.
