-- Brembo Academy: safe, read-only schema audit for Supabase SQL Editor.
-- This query reads metadata only. It does NOT read user rows, email addresses,
-- stored secrets, OAuth credentials, or function source code.
-- Run the whole query and share the single JSON result with the developer.

with user_schemas as (
  select n.nspname as schema_name
  from pg_catalog.pg_namespace as n
  where n.nspname <> 'information_schema'
    and n.nspname not like 'pg_%'
    and n.nspname not in (
      'auth', 'storage', 'realtime', '_realtime', 'extensions',
      'graphql', 'graphql_public', 'vault', 'cron', 'net',
      'supabase_migrations', 'supabase_functions', 'pgbouncer',
      'pgsodium', 'pgsodium_masks', 'pgsodium_keyholder'
    )
),
relations as (
  select c.oid, n.nspname as schema_name, c.relname as table_name,
         c.relkind, c.relrowsecurity as rls_enabled,
         c.relforcerowsecurity as rls_forced
  from pg_catalog.pg_class as c
  join pg_catalog.pg_namespace as n on n.oid = c.relnamespace
  join user_schemas as s on s.schema_name = n.nspname
  where c.relkind in ('r', 'p', 'v', 'm', 'f')
),
report as (
  select jsonb_build_object(
    'generated_at', now(),
    'note', 'Metadata only; no table rows or function source code included.',
    'tables_and_columns', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'schema', r.schema_name,
          'table', r.table_name,
          'relation_type', case r.relkind
            when 'r' then 'table'
            when 'p' then 'partitioned_table'
            when 'v' then 'view'
            when 'm' then 'materialized_view'
            when 'f' then 'foreign_table'
            else r.relkind::text
          end,
          'rls_enabled', r.rls_enabled,
          'rls_forced', r.rls_forced,
          'columns', coalesce((
            select jsonb_agg(
              jsonb_build_object(
                'name', col.column_name,
                'position', col.ordinal_position,
                'type', col.data_type,
                'database_type', col.udt_name,
                'nullable', col.is_nullable = 'YES',
                'identity', col.is_identity = 'YES',
                'generated', col.is_generated <> 'NEVER'
              ) order by col.ordinal_position
            )
            from information_schema.columns as col
            where col.table_schema = r.schema_name
              and col.table_name = r.table_name
          ), '[]'::jsonb)
        ) order by r.schema_name, r.table_name
      )
      from relations as r
    ), '[]'::jsonb),
    'constraints', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'schema', n.nspname,
          'table', tbl.relname,
          'name', con.conname,
          'type', case con.contype
            when 'p' then 'primary_key'
            when 'u' then 'unique'
            when 'f' then 'foreign_key'
            when 'c' then 'check'
            when 'x' then 'exclusion'
            else con.contype::text
          end,
          'definition', pg_catalog.pg_get_constraintdef(con.oid, true)
        ) order by n.nspname, tbl.relname, con.conname
      )
      from pg_catalog.pg_constraint as con
      join pg_catalog.pg_class as tbl on tbl.oid = con.conrelid
      join pg_catalog.pg_namespace as n on n.oid = tbl.relnamespace
      join user_schemas as s on s.schema_name = n.nspname
    ), '[]'::jsonb),
    'indexes', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'schema', idx.schemaname,
          'table', idx.tablename,
          'name', idx.indexname,
          'definition', idx.indexdef
        ) order by idx.schemaname, idx.tablename, idx.indexname
      )
      from pg_catalog.pg_indexes as idx
      join user_schemas as s on s.schema_name = idx.schemaname
    ), '[]'::jsonb),
    'rls_policies', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'schema', pol.schemaname,
          'table', pol.tablename,
          'name', pol.policyname,
          'permissive', pol.permissive,
          'roles', pol.roles,
          'command', pol.cmd,
          'using_expression', pol.qual,
          'check_expression', pol.with_check
        ) order by pol.schemaname, pol.tablename, pol.policyname
      )
      from pg_catalog.pg_policies as pol
      join user_schemas as s on s.schema_name = pol.schemaname
    ), '[]'::jsonb),
    'triggers', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'schema', n.nspname,
          'table', tbl.relname,
          'name', trg.tgname,
          'enabled_state', case trg.tgenabled
            when 'O' then 'enabled'
            when 'D' then 'disabled'
            when 'R' then 'replica'
            when 'A' then 'always'
            else trg.tgenabled::text
          end,
          'definition', pg_catalog.pg_get_triggerdef(trg.oid, true),
          'trigger_function', proc.proname,
          'function_is_security_definer', proc.prosecdef
        ) order by n.nspname, tbl.relname, trg.tgname
      )
      from pg_catalog.pg_trigger as trg
      join pg_catalog.pg_class as tbl on tbl.oid = trg.tgrelid
      join pg_catalog.pg_namespace as n on n.oid = tbl.relnamespace
      join user_schemas as s on s.schema_name = n.nspname
      join pg_catalog.pg_proc as proc on proc.oid = trg.tgfoid
      where not trg.tgisinternal
    ), '[]'::jsonb),
    'functions_metadata_only', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'schema', n.nspname,
          'name', proc.proname,
          'kind', case proc.prokind
            when 'f' then 'function'
            when 'p' then 'procedure'
            when 'a' then 'aggregate'
            when 'w' then 'window_function'
            else proc.prokind::text
          end,
          'arguments', pg_catalog.pg_get_function_identity_arguments(proc.oid),
          'returns', pg_catalog.pg_get_function_result(proc.oid),
          'security_definer', proc.prosecdef,
          'volatility', case proc.provolatile
            when 'i' then 'immutable'
            when 's' then 'stable'
            when 'v' then 'volatile'
            else proc.provolatile::text
          end,
          'configured_settings', proc.proconfig
        ) order by n.nspname, proc.proname,
          pg_catalog.pg_get_function_identity_arguments(proc.oid)
      )
      from pg_catalog.pg_proc as proc
      join pg_catalog.pg_namespace as n on n.oid = proc.pronamespace
      join user_schemas as s on s.schema_name = n.nspname
      where proc.prokind in ('f', 'p')
    ), '[]'::jsonb),
    'table_grants', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'schema', grant_info.table_schema,
          'table', grant_info.table_name,
          'grantee', grant_info.grantee,
          'privilege', grant_info.privilege_type,
          'grantable', grant_info.is_grantable = 'YES'
        ) order by grant_info.table_schema, grant_info.table_name,
          grant_info.grantee, grant_info.privilege_type
      )
      from information_schema.role_table_grants as grant_info
      join user_schemas as s on s.schema_name = grant_info.table_schema
    ), '[]'::jsonb),
    'custom_enum_types', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'schema', n.nspname,
          'type', typ.typname,
          'values', (
            select jsonb_agg(enum.enumlabel order by enum.enumsortorder)
            from pg_catalog.pg_enum as enum
            where enum.enumtypid = typ.oid
          )
        ) order by n.nspname, typ.typname
      )
      from pg_catalog.pg_type as typ
      join pg_catalog.pg_namespace as n on n.oid = typ.typnamespace
      join user_schemas as s on s.schema_name = n.nspname
      where typ.typtype = 'e'
    ), '[]'::jsonb)
  ) as audit_result
)
select audit_result
from report;
