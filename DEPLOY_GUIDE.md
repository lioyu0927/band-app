# 들불 앱 배포 가이드 (Supabase + GitHub + Vercel)

코드 설정(`index.html`, `vercel.json`, `.gitignore`, `supabase-config.js`, `supabase_schema.sql`, `app.js` DB 연동)은 모두 완료되어 있습니다.
아래 3단계만 직접 진행하시면 바로 인터넷에 배포됩니다.

---

## 1. Supabase 프로젝트 및 DB 만들기 (약 3분)
1. [Supabase](https://supabase.com) 로그인 → **New Project** 클릭 (Region은 `Seoul` 또는 `Tokyo` 추천)
2. 왼쪽 메뉴 **SQL Editor** → **New query** 클릭
3. 이 폴더의 `supabase_schema.sql` 전체 내용을 복사해 붙여넣고 **Run** 클릭
4. 왼쪽 메뉴 **Project Settings → API**에서 아래 2가지를 복사:
   - **Project URL**
   - **`anon` (public) key** *(절대 `service_role` 키를 넣지 마세요)*
5. 이 폴더의 `supabase-config.js` 파일을 열고 `url`과 `anonKey`에 붙여넣고 저장

---

## 2. GitHub에 코드 올리기 (약 2분)
GitHub에서 새 저장소(Repository, 예: `deulbul-app`)를 만든 뒤, 터미널에서 아래 명령어를 실행하세요:

```bash
cd /Users/lio/들불앱/개발
git init
git add .
git commit -m "들불 앱 첫 배포"
git branch -M main
git remote add origin https://github.com/내아이디/deulbul-app.git
git push -u origin main
```

---

## 3. Vercel로 배포하기 (약 1분)
1. [Vercel](https://vercel.com)에 GitHub 계정으로 로그인
2. **Add New → Project** → `deulbul-app` 저장소 **Import**
3. 별도 설정 변경 없이 **Deploy** 클릭!
4. 완료되면 발급된 `https://xxxx.vercel.app` 주소로 접속해 확인하세요.
   - 핸드폰과 PC에서 각각 접속해 예약을 등록하고 새로고침했을 때 같은 데이터가 보이면 Supabase 연동 성공입니다!
