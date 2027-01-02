#!/bin/bash
# Rebuilds the throwaway Stage 1 test database: a copy of the restored export plus the Stage 1 migrations.
# Usage: build.sh [folder holding the 0029..0034 migration files; default drizzle/migrations]. Never point this at the live database.
# Needs the throwaway server under /tmp/s1 holding database "kolahai" (a restored export); see README.md.
set -e
. /tmp/s1/env.sh
DIR=${1:-drizzle/migrations}
$SU -d postgres -c "drop database if exists w1" 2>/dev/null
$SU -d postgres -c "drop role if exists kolahai_approval_executor" 2>/dev/null   # roles belong to the whole test server
$SU -d postgres -c "create database w1 template kolahai"
for n in 0029 0030 0031 0032 0033 0034; do
  f=$(ls "$DIR"/$n*.sql | head -1)
  # Each migration runs as the non-superuser database owner, in one transaction, as it does on the live database.
  $PGB/psql -h /tmp/s1 -p 5611 -U postgres -d w1 -v ON_ERROR_STOP=1 -q -1 -f "$f" >/dev/null && echo "applied $(basename "$f")"
done
