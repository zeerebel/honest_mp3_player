#!/usr/bin/env bash
# npm-free runner: php -l, node --check, PHP harness, kit test, Chromium (require('playwright'); never run `playwright install`).
# Env: FLUXPLAYER_TEST_PORT (default 9236), ONLY (regex filter for browser tests).
set -uo pipefail
cd "$(dirname "$0")/.."
rc=0
echo "== php -l =="
for f in flux-player.php uninstall.php tests/*.php; do php -l "$f" >/dev/null || { echo "LINT FAIL $f"; rc=1; }; done
echo "== node --check =="
for f in assets/js/*.js tests/*.js; do node --check "$f" || { echo "SYNTAX FAIL $f"; rc=1; }; done
echo "== PHP harness =="
php tests/php-harness.php | tail -3 || rc=1
php tests/php-harness.php >/dev/null || rc=1
echo "== Flux Family Kit =="
php tests/test-family-kit.php | tail -2 || rc=1
php tests/test-family-kit.php >/dev/null || rc=1
echo "== Browser (Chromium only) =="
node tests/browser.test.js || rc=1
exit $rc
