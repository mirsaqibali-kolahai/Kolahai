# Stage 1 (business ordering) database tests

Never run these against the live database. They run on a throwaway PostgreSQL server that holds a restored copy of a database export, with migrations 0029–0034 applied on top as the non-superuser database owner.

1. Start a throwaway server under `/tmp/s1` (socket `/tmp/s1`, port 5611, superuser `supabase_admin`) and create the roles `postgres` (CREATEROLE, BYPASSRLS, not superuser), `anon`, `authenticated`, `service_role` (BYPASSRLS) and `authenticator`.
2. Restore the `auth` and `public` schemas of a verified export into database `kolahai` (owners kept), and grant `postgres` and the three app roles usage on `auth`.
3. `bash src/test/staging/stage1/build.sh` creates database `w1` from that copy and applies the six migrations from `drizzle/migrations`.
4. `python3 src/test/staging/stage1/tests.py [-v]` runs the checks and exits non-zero on any failure.

Groups: A business approval (status rules, forged-setting and role attempts, history, emails) · B ordering rules (approval, 20 / 128 jars, 7 / 30 days, price tiers, shared 128-jar day, existing payment rules) · C wallet and ledger (recharge limits, identity checks, commit-time reconciliation, no direct writes) · D cancellation and refunds (cutoff on every path) · E simultaneous requests · F reconciliation.

Run on 2 Jan 2027 against the 2 January export: 252 of 252 passed, before and after the migrations were applied to the live database.
