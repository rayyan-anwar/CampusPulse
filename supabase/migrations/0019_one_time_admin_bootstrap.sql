create table if not exists public.admin_bootstrap_tokens(
 id uuid primary key default gen_random_uuid(),
 token_hash text not null unique,
 consumed_at timestamptz,
 created_at timestamptz not null default now()
);
alter table public.admin_bootstrap_tokens enable row level security;
revoke all on public.admin_bootstrap_tokens from public,anon,authenticated;
grant select,insert,update,delete on public.admin_bootstrap_tokens to service_role;
create or replace function public.consume_admin_bootstrap_token(p_token_hash text)
returns boolean language plpgsql security definer set search_path=public as $$
declare v_id uuid;
begin
 if exists(select 1 from public.profiles where role='admin') then return false; end if;
 update public.admin_bootstrap_tokens set consumed_at=now()
 where token_hash=p_token_hash and consumed_at is null
 returning id into v_id;
 return v_id is not null;
end; $$;
revoke all on function public.consume_admin_bootstrap_token(text) from public,anon,authenticated;
grant execute on function public.consume_admin_bootstrap_token(text) to service_role;
