begin;

create extension if not exists pgtap with schema extensions;

select plan(6);

select ok(
  to_regprocedure('public.delete_passkey_credential(uuid,text)') is not null,
  'atomic passkey deletion RPC exists'
);

select ok(
  not has_function_privilege('anon', 'public.delete_passkey_credential(uuid,text)', 'EXECUTE'),
  'anonymous users cannot execute passkey deletion'
);

select ok(
  not has_function_privilege('authenticated', 'public.delete_passkey_credential(uuid,text)', 'EXECUTE'),
  'authenticated clients cannot execute passkey deletion directly'
);

select ok(
  has_function_privilege('service_role', 'public.delete_passkey_credential(uuid,text)', 'EXECUTE'),
  'service role can execute passkey deletion'
);

select ok(
  exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.oid = 'public.delete_passkey_credential(uuid,text)'::regprocedure
      and p.prosecdef
      and coalesce(array_to_string(p.proconfig, ','), '') like '%search_path=public%'
  ),
  'passkey deletion is SECURITY DEFINER with fixed search_path'
);

select ok(
  not exists (
    select 1
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r', 'p')
      and not exists (
        select 1
        from pg_depend d
        where d.classid = 'pg_class'::regclass
          and d.objid = c.oid
          and d.deptype = 'e'
      )
      and not c.relrowsecurity
  ),
  'all public tables have row-level security enabled'
);

select * from finish();

rollback;
