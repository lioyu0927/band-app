-- ============================================================
-- 들불 (합주실 대시보드) Supabase 테이블 생성 SQL
-- 사용 방법: Supabase 대시보드 > SQL Editor > New query 에 붙여넣고 Run 클릭
-- ============================================================

-- 1. 합주실 예약 테이블 (캘린더 날짜 기반)
create table if not exists public.reservations (
    id text primary key,
    date text not null default '',
    time text not null default '',
    day integer not null default 0,
    start_idx integer not null default 0,
    end_idx integer not null default 0,
    title text not null,
    name text not null,
    color text not null,
    created_at timestamptz default now()
);

-- 기존 테이블이 이미 생성되어 있을 경우 날짜/시간 컬럼 안전 추가
alter table public.reservations add column if not exists date text not null default '';
alter table public.reservations add column if not exists time text not null default '';

-- 2. 시장통 (멤버 모집 공고) 테이블
create table if not exists public.posts (
    id text primary key,
    title text not null,
    genre text not null,
    appeal text not null,
    instruments jsonb not null default '[]'::jsonb,
    created_at timestamptz default now()
);

-- 3. 아지트 소식통 (공지/게시글 + 댓글) 테이블
create table if not exists public.notices (
    id text primary key,
    title text not null,
    content text not null,
    comments jsonb not null default '[]'::jsonb,
    created_at timestamptz default now()
);

-- 4. 합주 일정 조율 테이블
create table if not exists public.coordinations (
    id text primary key,
    name text not null,
    members jsonb not null default '[]'::jsonb,
    slots jsonb not null default '{}'::jsonb,
    created_at timestamptz default now()
);

-- 5. 커뮤니티 채팅 메시지 테이블
create table if not exists public.messages (
    id text primary key,
    room_id integer not null,
    sender text not null,
    text text not null,
    time bigint not null,
    created_at timestamptz default now()
);

-- ============================================================
-- RLS (Row Level Security) 활성화 및 초기 공개 정책
-- (추후 로그인 기능을 붙일 때 auth.uid() 기준으로 정책을 강화하세요)
-- ============================================================
alter table public.reservations enable row level security;
alter table public.posts enable row level security;
alter table public.notices enable row level security;
alter table public.coordinations enable row level security;
alter table public.messages enable row level security;

drop policy if exists "public_all_reservations" on public.reservations;
create policy "public_all_reservations" on public.reservations for all using (true) with check (true);

drop policy if exists "public_all_posts" on public.posts;
create policy "public_all_posts" on public.posts for all using (true) with check (true);

drop policy if exists "public_all_notices" on public.notices;
create policy "public_all_notices" on public.notices for all using (true) with check (true);

drop policy if exists "public_all_coordinations" on public.coordinations;
create policy "public_all_coordinations" on public.coordinations for all using (true) with check (true);

drop policy if exists "public_all_messages" on public.messages;
create policy "public_all_messages" on public.messages for all using (true) with check (true);

-- ============================================================
-- 초기 예시 데이터 (중복 실행해도 안전합니다)
-- ============================================================
insert into public.reservations (id, date, time, day, start_idx, end_idx, title, name, color)
values ('sample-res-1', to_char(current_date + 1, 'YYYY-MM-DD'), '19:00 ~ 21:00', 0, 0, 0, '[예시] 들불 정기 합주', '김뮤직', '#6366f1')
on conflict (id) do nothing;

insert into public.posts (id, title, genre, appeal, instruments)
values (
    'sample-post-1',
    '합주실 정기 대관 팀원 구합니다',
    'Classic Rock',
    '주 1회 합주 가능하신 분 연락주세요!',
    '[{"type":"베이스","member":""},{"type":"건반","member":"이민호"}]'::jsonb
)
on conflict (id) do nothing;

insert into public.notices (id, title, content, comments)
values (
    'sample-notice-1',
    '앰프 사용 시 주의사항',
    '사용 후 반드시 전원을 꺼주시고 볼륨을 0으로 낮춰주세요.',
    '[]'::jsonb
)
on conflict (id) do nothing;

insert into public.coordinations (id, name, members, slots)
values (
    'sample-coord-1',
    '예시: 들불 밴드 1기',
    '[{"name":"김기타","color":"#6366f1"},{"name":"박드럼","color":"#10b981"}]'::jsonb,
    '{"2-10":["김기타","박드럼"],"2-11":["김기타","박드럼"],"4-11":["김기타"],"5-5":["김기타","박드럼"],"5-6":["박드럼"]}'::jsonb
)
on conflict (id) do nothing;
