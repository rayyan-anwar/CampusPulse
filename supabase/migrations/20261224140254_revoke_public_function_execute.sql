-- Remove PostgreSQL's default PUBLIC EXECUTE access from application RPCs.
-- Explicit grants to authenticated and service_role remain intact.
revoke execute on all functions in schema public from public;
revoke execute on all functions in schema public from anon;

-- Keep future functions created by the migration owner private by default.
alter default privileges for role postgres in schema public
  revoke execute on functions from public;
