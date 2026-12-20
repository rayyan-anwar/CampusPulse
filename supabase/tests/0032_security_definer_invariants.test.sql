begin;

create extension if not exists pgtap with schema extensions;

select plan(4);

select ok(
  not exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public'
      and p.prosecdef
      and has_function_privilege('anon',p.oid,'EXECUTE')
  ),
  'no public SECURITY DEFINER function is executable by anon'
);

select ok(
  not exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public'
      and p.prosecdef
      and has_function_privilege('authenticated',p.oid,'EXECUTE')
      and not exists (
        select 1 from unnest(coalesce(p.proconfig,array[]::text[])) cfg
        where cfg like 'search_path=%'
      )
  ),
  'every authenticated-callable SECURITY DEFINER function fixes search_path'
);

select ok(
  not exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public'
      and p.prosecdef
      and has_function_privilege('authenticated',p.oid,'EXECUTE')
      and p.prosrc !~* 'auth[.]uid[[:space:]]*[(][[:space:]]*[)]'
  ),
  'every authenticated-callable SECURITY DEFINER function derives caller identity from auth.uid()'
);

select ok(
  not exists (
    select 1
    from (values
      ('admin_bootstrap_tokens'),
      ('passkey_challenges'),
      ('passkey_credentials')
    ) as service_tables(table_name)
    where has_table_privilege('anon', format('public.%I', table_name), 'SELECT,INSERT,UPDATE,DELETE')
       or has_table_privilege('authenticated', format('public.%I', table_name), 'SELECT,INSERT,UPDATE,DELETE')
  ),
  'service-only credential and bootstrap tables are inaccessible to anon and authenticated'
);

select * from finish();

rollback;
