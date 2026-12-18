# Staging-only database tests

Never run these against the live database: they truncate `orders` and create `lt_*` helpers.
They run on a throwaway PostgreSQL built from `drizzle/migrations` (stub `auth.users`, `auth.uid()`, the `anon` / `authenticated` / `service_role` roles and the `supabase_realtime` publication first).

- `seed.sql` — three drivers (128, 128 and 60 jars), three zones, and the `lt_place` checkout-write helper.
- `capacity.sql` — 100 / 128 / 129 / 150 / 200 orders over one, two and three zones.
- `retry.sql` — a failed night, retry, repeated retry and over-capacity route saves.
- `one.pgb` — pgbench script: `pgbench -n -c <users> -j 8 -t 1 -D run=<id> -f one.pgb`.
