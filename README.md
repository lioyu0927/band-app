# SYNC ON (들불앱) — 프로젝트 아키텍처 & 빠른 참조 가이드

> 밴드 합주 일정·조율, 곡 추천·투표·미리듣기, 공지·댓글·답글, 실시간 채팅, 참여 서버 통합 알림, 어드민 콘솔을 제공하는 멀티 서버 React + Supabase 웹 앱 (`band-azit-server` v2.0.0)

---

## 1. 기술 스택 & 실행 명령

- **Frontend**: React 18 (`react`, `react-dom`), Vite 6, Tailwind CSS 3, `lucide-react`
- **Backend / DB**: `@supabase/supabase-js` (PostgreSQL + Realtime `postgres_changes` & `presence`) — 미연결 시 `localStorage` 자동 폴백
- **Server / Proxy**: Express (`server.js`) 및 Vercel Serverless (`api/songs/search.js` — iTunes US → iTunes JP → Deezer 3단 음악 검색 프록시)
- **명령어**:
  - `npm run dev` — Vite 개발 서버
  - `npm run build` — 프로덕션 빌드 (`dist/` 생성, 수정 후 필수 검증)
  - `npm run deploy` — Vercel 프로덕션 즉시 배포 (`vercel --prod --yes`, 연결 프로젝트: `lio-f095/badf` → `https://iambandmannotabusinessman.vercel.app`, `git push` 시 `.git/hooks/pre-push` → `scripts/auto-deploy.sh`로도 자동 실행)
  - `npm start` — Express 정적 서빙 + `/api/songs/search` 프록시 (`server.js`)

---

## 2. 라우팅 구조 (History API 기반 SPA)

| 경로 | 렌더링 컴포넌트 | 설명 |
| :--- | :--- | :--- |
| `/` | `ServerLobbyView` | 로그인 게이트(통합 간편 로그인·회원가입) → 내 가입 서버 목록, 서버 코드 참여, 새 서버 생성, 참여 서버 알림 |
| `/s/:slug` | `BandWorkspace` → `HomeView` | 서버 홈 (좌측 정렬 프로필 헤더, 간편 로그인, 벤토 메뉴) |
| `/s/:slug/schedule` | `ScheduleSection` | 확정 합주 캘린더 + 내 가능일 드래그 체크 & 시간대 설정 |
| `/s/:slug/songs` | `SongSelectorView` | 음악 검색/직접 등록, 좋아요 RPC 투표, 댓글·답글, 오디오 미니플레이어 |
| `/s/:slug/notices` | `NoticeSection` | 공지사항·게시판 (고정 공지 `[📌] `, 댓글·답글) |
| `/s/:slug/chat` | `ChatRoomView` | 팀 실시간 채팅 (읽지 않은 메시지 배지 연동) |
| `/admin` | `AdminDashboardView` | 관리자 콘솔 (로그인/생성 폼에서 이름 비우고 6자리 패스코드 입력 시 진입) |

---

## 3. 디렉터리 & 파일 맵 (바로 찾아가기)

### 루트
- [index.html](file:///Users/lio/개발/들불앱/index.html) — 모바일 viewport(`user-scalable=no`, `viewport-fit=cover`) 및 메타 태그
- [server.js](file:///Users/lio/개발/들불앱/server.js) / [vercel.json](file:///Users/lio/개발/들불앱/vercel.json) — Strict CSP 헤더, SPA rewrite, `/api/songs/search` 연결
- [api/songs/search.js](file:///Users/lio/개발/들불앱/api/songs/search.js) — 동일 출처 음악 검색 프록시 (5분 메모리 캐시)
- [api/studios/search.js](file:///Users/lio/개발/들불앱/api/studios/search.js) — 카카오 로컬 검색 API 프록시 (`KAKAO_REST_API_KEY` 우선, `NAVER_CLIENT_ID`/`NAVER_CLIENT_SECRET` 폴백, 5분 메모리 캐시)
- [supabase_schema.sql](file:///Users/lio/개발/들불앱/supabase_schema.sql) — 10개 테이블 + `adjust_song_likes` RPC + RLS + Realtime publication

### 코어 (`src/`)
- [src/main.jsx](file:///Users/lio/개발/들불앱/src/main.jsx) — React 루트 마운트 + `ErrorBoundary`
- [src/index.css](file:///Users/lio/개발/들불앱/src/index.css) — CSS 변수(`--ease-apple`, `--ease-spring`), Apple 글래스/카드, 토스트, 인터랙티브 애니메이션(`stagger-item`, `interactive-card`, `animate-view-slide-left/right`, `animate-heart-pop`, `animate-bell-ring`, `animate-copy-pop`, `animate-msg-pop`, `animate-highlight-pulse`, `eq-bar`)
- [src/App.jsx](file:///Users/lio/개발/들불앱/src/App.jsx) — 전역 통합 계정(`globalUser`) 및 가입 서버 필터링(`myServers`), 서버 코드 참여·서버 나가기, 어드민 스텔스 열람 모드(`isAdminStealth`), 메타 폴백(`__server_meta__`), 서버 잠금 해제(`sessionStorage`), 참여 서버 알림 수집/Realtime 구독, 글로벌 토스트
- [src/BandWorkspace.jsx](file:///Users/lio/개발/들불앱/src/BandWorkspace.jsx) — 전역 계정 자동 로그인·초대 링크 가입 연동, 어드민 스텔스 세션(로그·접속자·참여자 비노출), 서버별 6개 테이블 로드 & Realtime 구독, Presence 온라인 멤버 추적, `PullToRefresh` 연동, 알림 발행(`emitServerNotification`), 프로필/공유/예약/공지 모달 제어

### 화면 (`src/views/`)
- [src/views/ServerLobbyView.jsx](file:///Users/lio/개발/들불앱/src/views/ServerLobbyView.jsx) — 미로그인 시 로그인/가입 게이트(전체 서버 목록 비공개), 로그인 후 내 가입 서버 그리드 + 서버 코드 참여/새 서버 만들기 탭
- [src/views/HomeView.jsx](file:///Users/lio/개발/들불앱/src/views/HomeView.jsx) — 좌측 정렬 서버 프로필 헤더(원형 사진 + 서버명/메타/공유·복사·설정 버튼/참여자) + `GuestLoginCard` + 벤토 메뉴
- [src/views/GuestLoginCard.jsx](file:///Users/lio/개발/들불앱/src/views/GuestLoginCard.jsx) — 콤팩트 1줄 간편 로그인 (`간편 로그인` 제목 옆 작은 안내문구 배치)
- [src/views/ScheduleSection.jsx](file:///Users/lio/개발/들불앱/src/views/ScheduleSection.jsx) — 캘린더, 포인터 드래그 다중 날짜 체크(`data-date-key`, `touch-none`), 시간대 프리셋, 합주 확정 공유
- [src/views/SongSelectorView.jsx](file:///Users/lio/개발/들불앱/src/views/SongSelectorView.jsx) — 추천곡 순위, 좋아요 하트 팝, 재생 이퀄라이저, 댓글·답글, 하단 고정 오디오 플레이어
- [src/views/NoticeSection.jsx](file:///Users/lio/개발/들불앱/src/views/NoticeSection.jsx) — 상단 고정 공지, 댓글·대댓글, 알림 클릭 시 자동 펼침/하이라이트
- [src/views/ChatViews.jsx](file:///Users/lio/개발/들불앱/src/views/ChatViews.jsx) — 날짜 구분선, 말풍선(`animate-msg-pop`), 링크 자동 변환

### 공통 컴포넌트 (`src/components/`)
- [src/components/Icon.jsx](file:///Users/lio/개발/들불앱/src/components/Icon.jsx) — **중요**: `lucide-react` 아이콘은 `ICON_MAP`에 수동 등록해야 렌더링됨
- [src/components/BrandLogo.jsx](file:///Users/lio/개발/들불앱/src/components/BrandLogo.jsx) — 공식 SYNC ON 3중 편심 공명 링 심볼(`SyncOnMark`) 및 가로형 워드마크(`SyncOnLogo`, `public/favicon.svg` 연동)
- [src/components/Layout.jsx](file:///Users/lio/개발/들불앱/src/components/Layout.jsx) — `AppleGlobalNav`(아바타, 알림 벨, 공유, 참여자 팝오버), `MobileBottomNav`, `MobileActionFab`, `NAV_ITEMS`
- [src/components/Common.jsx](file:///Users/lio/개발/들불앱/src/components/Common.jsx) — `ErrorBoundary`, `SectionHeader`, `LinkifiedText`, `ModalLayout`(ESC/Tab 포커스 트랩 Portal)
- [src/components/Modals.jsx](file:///Users/lio/개발/들불앱/src/components/Modals.jsx) — `ServerPasscodeModal`, `AuthRequiredModal`, `NoticeModal`, `EditNoticeModal`, `ReservationModal`, `SongAddModal`, `FeedbackModal`, `ServerProfileModal`(업로드·6종 캔버스 프리셋·URL), `ServerShareModal`
- [src/components/ServerAvatar.jsx](file:///Users/lio/개발/들불앱/src/components/ServerAvatar.jsx) — 살짝 둥근 네모 서버 프로필 사진(`xs|sm|md|lg|xl`, 편집 카메라 배지, 이니셜 폴백)
- [src/components/FloatingChatWidget.jsx](file:///Users/lio/개발/들불앱/src/components/FloatingChatWidget.jsx) — 페메 스타일 플로팅 실시간 채팅 버블(드래그 스냅 이동, 미리보기 팝업, 캘린더와 동시 사용 가능한 미니 채팅창)
- [src/components/StudioAndSettlementModals.jsx](file:///Users/lio/개발/들불앱/src/components/StudioAndSettlementModals.jsx) — `StudioFinderModal`(합주실 지도 검색·즐겨찾기), `SettlementModal`(합주비 N빵 계산·계좌·입금 체크), `ServerOwnerModal`(서버장 등록·위임·강퇴·비번·삭제)
- [src/components/PullToRefresh.jsx](file:///Users/lio/개발/들불앱/src/components/PullToRefresh.jsx) — 최상단 터치 아래로 당기기 새로고침 (모달·캘린더 드래그·내부 스크롤 예외 처리)
- [src/components/NotificationCenter.jsx](file:///Users/lio/개발/들불앱/src/components/NotificationCenter.jsx) — 알림 종 아이콘/배지, 필터(`전체`/`내게 온 알림`/`게시글`/`댓글·답글`), 브라우저 푸시 및 서버별 뮤트 설정

### 어드민 (`src/admin/`)
- [src/admin/AdminDashboardView.jsx](file:///Users/lio/개발/들불앱/src/admin/AdminDashboardView.jsx) — 7개 탭(`overview`, `servers`, `users`, `feedback`, `tables_viz`, `database`, `system`), 스텔스 입장·서버장/잠금 제어, 이벤트 스트림 필터, DB 탐색기(`전체`/`상세` + CSV/JSON 복사)
- [src/admin/AdminOperationsPanels.jsx](file:///Users/lio/개발/들불앱/src/admin/AdminOperationsPanels.jsx) — `AdminUsersPanel`(전역 통합 계정·서버별 소속 배정/제거/삭제), `AdminDbIntegrityCard`(고아 레코드·빈 메타 자동 진단 및 일괄 정리)
- [src/admin/AdminCharts.jsx](file:///Users/lio/개발/들불앱/src/admin/AdminCharts.jsx) — `ADMIN_TABLES`(10개), `EVENT_TYPE_META`, 실시간/시간대/도넛/서버별/트래픽 차트, `AllTablesVisualizationBoard`(10개 전 테이블 개별 시각화 보드)

### 유틸 & 설정 (`src/config/`, `src/utils/`)
- [src/config/supabase.js](file:///Users/lio/개발/들불앱/src/config/supabase.js) — Supabase 클라이언트 초기화
- [src/utils/helpers.js](file:///Users/lio/개발/들불앱/src/utils/helpers.js) — `STYLES`, 날짜/추천일/시간겹침, 슬러그 라우팅, `copyText`, `compressImageFile`(240×240 WebP/JPEG), `searchSongsItunes`
- [src/utils/mappers.js](file:///Users/lio/개발/들불앱/src/utils/mappers.js) — `isDbSetupError`, `dbMappers`
- [src/utils/auth.js](file:///Users/lio/개발/들불앱/src/utils/auth.js) — 전역 통합 계정 인증(`server_members.__global_account__` + 기존 서버 계정 자동 마이그레이션), 가입 서버 목록 조회, 서버 멤버십 보장
- [src/utils/security.js](file:///Users/lio/개발/들불앱/src/utils/security.js) — `clampText`, `sanitizeHttpsUrl`, `sanitizeAvatarUrl`, Salted SHA-256, `allowRate`, `isOwner`, 관리자 패스코드 검증
- [src/utils/useStorage.js](file:///Users/lio/개발/들불앱/src/utils/useStorage.js) — `localStorage` 훅 + 탭 간 `storage` 동기화
- [src/utils/notifications.js](file:///Users/lio/개발/들불앱/src/utils/notifications.js) — 참여 서버 관리, 알림 발행 및 `notices`/`songs` 기반 자동 파생·중복 제거
- [src/utils/traffic.js](file:///Users/lio/개발/들불앱/src/utils/traffic.js) & [src/utils/feedback.js](file:///Users/lio/개발/들불앱/src/utils/feedback.js) — 트래픽 로깅 및 의견함

---

## 4. DB 테이블 (10개) & 무중단 폴백 패턴

1. `servers` (`avatar_url`, `description` 포함)
2. `server_members` (서버별 Salted SHA-256 게스트 계정; `server_id = '__global_account__'`는 전역 통합 계정 저장용으로 내부 사용하며 어드민 집계 시 필터링함)
3. `reservations` (확정 합주)
4. `coordinations` (합주 일정 조율 보드 — 동시 덮어쓰기 방지를 위해 멤버별 독립 행 `schedm:<serverId>:<memberName>`을 기존 공용 행 `schedule-<serverId>` 위에 병합; `server_id`가 `__server_meta__`/`__chat_reads__`/`__song_dislikes__`/`__notif_reads__`인 내부 메타 행은 어드민 집계 시 필터링함)
5. `songs` (추천곡 + `comments` jsonb + `adjust_song_likes` RPC)
6. `notices` (공지/게시글 + `comments` jsonb)
7. `messages` (채팅)
8. `notifications` (참여 서버 활동 알림)
9. `traffic_logs` (실시간 활동 로그)
10. `feedback` (사용자 의견함)

- **폴백 규칙**: Supabase에 신규 컬럼/테이블이 아직 적용되지 않아 `isDbSetupError(error)`가 발생해도 앱이 깨지지 않도록 설계됨 (`servers` 메타 → `coordinations.__server_meta__` + `localStorage`, `notifications` → `notices`/`songs` 파생 + `localStorage`, `feedback` → `traffic_logs` 미러링 + `localStorage`).

### 주요 Storage 키
- 전역: `band_global_users`, `band_global_current_user`, `band_global_memberships`, `band_servers`, `band_server_profiles`, `band_joined_servers`, `band_read_notif_ids`, `band_notif_baseline`, `band_local_notifications`, `band_browser_notif_enabled`, `band_traffic_logs`, `band_user_feedback`
- 세션(`sessionStorage`): `band_unlocked_servers`
- 서버별(`band_s_<serverId>_*`): `guest_users`, `current_user`, `reservations`, `songs`, `liked_songs`, `notices`, `coordinations`, `messages`, `chat_last_read`, `members_list`

---

## 5. 수정 시 주의사항 체크리스트

1. **아이콘 추가**: `lucide-react`에서 import 후 반드시 `src/components/Icon.jsx`의 `ICON_MAP`에 등록할 것.
2. **CSP 호환성**: `server.js`와 `vercel.json`의 `img-src`/`media-src`/`connect-src` 정책을 준수할 것 (아바타 업로드는 `data:image/*` 또는 `https://`만 허용).
3. **모바일 터치 & 입력창**: `src/index.css`의 `@media (max-width: 639px)`에서 `input/textarea/select`를 `font-size: 16px`로 유지해 iOS 자동 줌을 방지함. Pull-to-Refresh는 `[data-date-key]`, `.touch-none`, `[role="dialog"]`를 피해야 함.
4. **빌드 검증**: 코드 수정 후 반드시 `npm run build`를 실행해 에러 없음을 확인할 것.
