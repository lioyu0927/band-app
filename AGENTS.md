---
description: 프로젝트 구조 및 아키텍처 자동 로드 규칙 (코드 분석 시 README.md 최우선 참조)
---

# SYNC ON (들불앱) 에이전트 작업 규칙

1. **폴더 전체 탐색 생략 & `README.md` 우선 참조**:
   - 이 워크스페이스에서 코드를 분석하거나 수정할 때 `find`/`ls`로 전체 폴더를 다시 훑거나 무관한 파일들을 읽지 말고, 아래 인라인된 `README.md`에서 라우팅, 파일 맵, DB 테이블, 스토리지 키, 주의사항을 즉시 확인한 뒤 수정 대상 파일만 직접 읽고 작업할 것.
2. **필수 아키텍처 불변 규칙**:
   - **아이콘 등록**: 새 `lucide-react` 아이콘을 사용할 때는 반드시 `src/components/Icon.jsx`의 `ICON_MAP`에 import 및 등록한다.
   - **DB 스키마 호환성**: `supabase_schema.sql`의 신규 컬럼/테이블을 조회·저장할 때는 `isDbSetupError`를 확인하는 기존 폴백 패턴을 유지한다.
   - **문서 최신화**: 새 파일, 라우트, DB 테이블, 주요 컴포넌트를 추가하거나 구조를 변경하면 `README.md`도 함께 업데이트한다.
   - **빌드 검증**: 코드 변경 후에는 `npm run build`를 실행해 번들링 오류가 없는지 검증한다.
   - **자동 커밋·푸시 및 배포**: 코드 수정과 `npm run build` 검증이 끝나면 별도 확인을 묻지 말고 즉시 `git add -A` → `git commit` → `git push origin main`까지 자동으로 실행한다 (`pre-push` 훅을 통해 `lio-f095/badf` → `https://iambandmannotabusinessman.vercel.app`으로 자동 배포됨).

@[Project README](./README.md)
