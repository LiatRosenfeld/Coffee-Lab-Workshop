#!/usr/bin/env bash
# Runs every test before a publish. Usage: bash test/run-all.sh   (add --live after publishing)
set -u
cd "$(dirname "$0")/.."
node tools/build.js >/dev/null
fail=0
node test/server.test.js || fail=1
node test/ui.test.js || fail=1
node test/qa.test.js || fail=1
node test/busy.test.js || fail=1
node test/checks.test.js || fail=1
node test/qr.test.js || fail=1
node test/newworkshop.test.js || fail=1
node test/groups.test.js || fail=1
node test/rounds.test.js || fail=1
if [ "${1:-}" = "--live" ]; then node test/live-check.js || fail=1; fi
if [ $fail = 0 ]; then echo; echo "All tests passed."; else echo; echo "Some tests failed (see FAIL lines above)."; fi
exit $fail
