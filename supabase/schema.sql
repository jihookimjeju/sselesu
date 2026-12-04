-- SSELESU 표와 사진 통. Supabase 화면의 SQL Editor 에 통째로 붙여 넣고 Run 하면 된다.
-- 여러 번 실행해도 괜찮게 만들었다.

create table if not exists items (
  id          text primary key,
  title       text not null,
  story       text not null,
  wants       text not null default '',
  deals       text[] not null,
  seller      text not null,
  seller_key  text not null,          -- 글을 올린 브라우저의 비밀 키. 화면에는 절대 보내지 않는다.
  photo_url   text not null,
  example     boolean not null default false,
  at          bigint not null
);

create table if not exists threads (
  id          text primary key,
  item_id     text not null references items(id) on delete cascade,  -- 물건을 지우면 대화방도 지운다
  buyer       text not null,
  buyer_key   text not null,
  seller      text not null,
  seller_key  text not null,
  at          bigint not null
);

create table if not exists messages (
  id          text primary key,
  thread_id   text not null references threads(id) on delete cascade,
  from_role   text not null check (from_role in ('buyer', 'seller')),
  text        text not null,
  at          bigint not null
);

create index if not exists threads_buyer_key on threads(buyer_key);
create index if not exists threads_seller_key on threads(seller_key);
create index if not exists messages_thread on messages(thread_id, at);

-- 서버만 비밀 키로 읽고 쓴다. 바깥(anon 키)에서는 아무것도 못 하게 RLS 를 켜고 규칙은 두지 않는다.
alter table items enable row level security;
alter table threads enable row level security;
alter table messages enable row level security;

-- 사진 통: 누구나 사진을 볼 수는 있고(public), 올리기·지우기는 서버만 한다.
insert into storage.buckets (id, name, public)
values ('photos', 'photos', true)
on conflict (id) do nothing;

-- 작성 예시: 첫사랑에게 받은 손편지. 주인이 없는 글이라 아무도 모르는 키를 둔다.
insert into items (id, title, story, wants, deals, seller, seller_key, photo_url, example, at)
values (
  'example01',
  '초등학교 5학년, 첫사랑에게 받은 손편지',
  E'2009년 겨울, 짝꿍이던 아이가 졸업식 날 몰래 필통에 넣어 준 편지예요.\n하늘색 편지지에 연필로 "중학교 가서도 나 까먹지 마"라고 적혀 있어요. 맞춤법은 세 군데 틀렸습니다.\n\n15년 동안 서랍 맨 아래 칸에 있었는데, 이제는 누군가의 서랍에서 다시 설렘이 되었으면 해서 내놓아요.\n편지 속 이름은 지웠어요. 접힌 자국과 지우개 자국은 그대로입니다.',
  '당신의 첫사랑 이야기 한 편, 아니면 오래된 스티커 한 장',
  array['free', 'barter'],
  '서랍정리중',
  md5(random()::text || clock_timestamp()::text),
  '/seed/letter.svg',
  true,
  1796083200000
)
on conflict (id) do nothing;
