# Staging-only database tests

Never run these against the live database: they truncate `orders` and create `lt_*` helpers.
They run on a throwaway PostgreSQL built from `drizzle/migrations` (stub `auth.users`, `auth.uid()`, the `anon` / `authenticated` / `service_role` roles and the `supabase_realtime` publication first).

- `seed.sql` — three drivers (128, 128 and 60 jars), three zones, and the `lt_place` checkout-write helper.
- `capacity.sql` — 100 / 128 / 129 / 150 / 200 orders over one, two and three zones.
- `retry.sql` — a failed night, retry, repeated retry and over-capacity route saves.
- `one.pgb` — pgbench script: `pgbench -n -c <users> -j 8 -t 1 -D run=<id> -f one.pgb`.

## Final readiness drills (19 Dec 2026)

## Holiday checks

After applying all migrations, run `src/test/delivery-holidays.integration.sql` on the isolated database with an admin role seeded. It checks admin-only changes, tomorrow-or-later validation, retained bookings, holiday-aware automatic dates, both calendars, mid-week and consecutive holidays, a 71-day closure, reopening and grants. Run once with zones and once without; never run it on production. `delivery-holidays-migration.sql` is the original staging draft of migration 0026, not an additional migration to apply after 0026.

### Readiness drill order

Run after `seed.sql`, in this order; paths inside the scripts expect them under `/tmp/final` and the database under `/tmp/staging`.

- `final_seed.sql` — two customers, an admin, addresses, six orders in every payment state and today's two routes.
- `sync_grants.py` + `live_grants.json` — copies the live table and function permissions onto the test database so access tests match live.
- `backup_drill.sh` + `fp.sql` — export, restore into a new database, compare row and structure fingerprints, then check the restored copy still works; repeats with 36,500 extra orders.
- `route_drill.sql` — failed night, retry, and checks for lost orders, duplicate stops, delivery date and driver assignment.
- `security_tests.py` — 79 access attempts as visitor, customer, driver and admin; every attempt is rolled back.
- `live_load.py` — read-only visitor test against the live site (homepage, zone outlines, delivery calendar, checkout settings). Writes nothing.
