-- Brembo Academy: read-only inspection of triggers attached to Supabase Auth users.
-- This inspects trigger metadata only; it does NOT read auth.users rows or function source code.
-- Run in Supabase SQL Editor and share the single JSON result.

select coalesce(
  jsonb_agg(
    jsonb_build_object(
      'trigger_name', trg.tgname,
      'enabled_state', case trg.tgenabled
        when 'O' then 'enabled'
        when 'D' then 'disabled'
        when 'R' then 'replica'
        when 'A' then 'always'
        else trg.tgenabled::text
      end,
      'trigger_definition', pg_catalog.pg_get_triggerdef(trg.oid, true),
      'function_schema', fn_schema.nspname,
      'function_name', fn.proname,
      'function_security_definer', fn.prosecdef,
      'function_search_path_setting', fn.proconfig
    ) order by trg.tgname
  ),
  '[]'::jsonb
) as auth_users_triggers
from pg_catalog.pg_trigger as trg
join pg_catalog.pg_class as tbl on tbl.oid = trg.tgrelid
join pg_catalog.pg_namespace as tbl_schema on tbl_schema.oid = tbl.relnamespace
join pg_catalog.pg_proc as fn on fn.oid = trg.tgfoid
join pg_catalog.pg_namespace as fn_schema on fn_schema.oid = fn.pronamespace
where tbl_schema.nspname = 'auth'
  and tbl.relname = 'users'
  and not trg.tgisinternal;
