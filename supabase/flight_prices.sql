-- 在 Supabase → SQL Editor 中执行，创建 flight_prices 表（与代码中表名一致）
create table if not exists public.flight_prices (
  id uuid primary key default gen_random_uuid(),
  origin text not null,
  destination text not null,
  price numeric not null,
  currency text not null default 'usd',
  airline text,
  departure_at timestamptz,
  transfer_summary text,
  created_at timestamptz not null default now()
);

create index if not exists flight_prices_route_created_idx
  on public.flight_prices (origin, destination, created_at asc);

alter table public.flight_prices enable row level security;

-- 服务端使用 service_role 写入时会绕过 RLS；若改用 anon 请自行添加 policy
