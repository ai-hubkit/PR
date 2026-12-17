#!/usr/bin/env bash
# Postyar — ری‌استارت اپ در app root واقعی Passenger (postelrobbal/api)
# تاریخچه: restart.txt قبلاً در app/tmp و postelrobbal/tmp زده می‌شد که هر دو اشتباه بودند.
set -u
export PATH=/opt/cpanel/ea-nodejs22/bin:$PATH
APIROOT="$HOME/postelrobbal/api"
APP="$HOME/postelrobbal/app"

echo '=== EVIDENCE: محتوای app root واقعی ==='
ls -la "$APIROOT" 2>/dev/null | head -30 || echo "APIROOT NOT FOUND: $APIROOT"

echo '=== EVIDENCE: زنجیرهٔ require در app.js (کد از کجا سرو می‌شود) ==='
sed -n '1,80p' "$APIROOT/app.js" 2>/dev/null || echo 'app.js NOT FOUND'

echo '=== PIDs BEFORE ==='
ps auxww | grep '[l]snode' | awk '{print "PID="$2, "START="$9}'

echo '=== RESTART AT CORRECT APP ROOT ==='
mkdir -p "$APIROOT/tmp"
touch "$APIROOT/tmp/restart.txt"
ls -la "$APIROOT/tmp/restart.txt"
sleep 30

echo '=== PIDs AFTER (اگر ری‌استارت واقعی شد، باید عوض شده باشند) ==='
ps auxww | grep '[l]snode' | awk '{print "PID="$2, "START="$9}'

echo '=== RE-VERIFY ==='
curl -s -o /dev/null -w 'GET  /api/v1/admin/settings/official-bots -> %{http_code}\n' "https://postyarhub.ir/api/v1/admin/settings/official-bots"
curl -s -o /dev/null -w 'POST /api/v1/admin/settings/official-bots/webhook-register -> %{http_code}\n' -X POST -H 'content-type: application/json' -d '{"platform":"telegram"}' "https://postyarhub.ir/api/v1/admin/settings/official-bots/webhook-register"
curl -s -o /dev/null -w 'GET  /api/v1/admin/overview (control) -> %{http_code}\n' "https://postyarhub.ir/api/v1/admin/overview"
curl -s -o /dev/null -w 'GET  /api/v1/settings/security (control) -> %{http_code}\n' "https://postyarhub.ir/api/v1/settings/security"

echo '=== DIAG (در صورت 404 باقی‌ماندن) ==='
grep -rln 'webhook-register' "$APP/dist" 2>/dev/null | head -3 || echo 'webhook-register NOT in dist'
echo '=== SCRIPT DONE ==='
