#!/usr/bin/env bash
# ============================================================================
# Postyar — faz4.sh  (فقط‌خواندنی + یک mv نظافت)
# شواهد کامل برای ۵ چرخهٔ بعدی: روبیکا-UX، ایتا، واتس‌اپ، تور آموزشی، افزونهٔ ووکامرس
# اجرا:  bash ~/postelrobbal/scripts/faz4.sh
# ============================================================================
set -u
APP="$HOME/postelrobbal/app"
FE="$HOME/postelrobbal/frontend"
LOGS="$HOME/postelrobbal/logs"
BK="$HOME/postelrobbal/backups"
PUB="$HOME/public_html"
mkdir -p "$LOGS" "$BK"

mv "$FE"/src/pages/dashboard/Channels.tsx.bak-* "$BK"/ 2>/dev/null || true
echo 'cleaned: Channels.tsx.bak-* moved to ~/postelrobbal/backups'

SS="$APP/src/modules/admin/system-settings.service.ts"
OBS="$APP/src/modules/channels/official-bot.service.ts"
CSR="$APP/src/modules/channels/channel.service.ts"
CRT="$APP/src/modules/channels/channel.routes.ts"
OUT="$LOGS/faz4-dump.txt"; : > "$OUT"

{
echo "###F0 sizes"
wc -l "$OBS" "$CSR" "$CRT" "$SS" \
  "$FE/src/pages/dashboard/Channels.tsx" "$FE/src/pages/dashboard/WooCommerce.tsx" \
  "$FE/src/pages/dashboard/Help.tsx" "$FE/src/layouts/Layout.tsx" \
  "$FE/src/pages/admin/AdminSettingsOfficialBots.tsx" "$FE/src/App.tsx" 2>/dev/null

echo "###F1 system-settings: symbols"
grep -n "OfficialBotSettingPlatform\|OfficialBotCredentials\|officialBot\|official_bot" "$SS" | head -40
echo "###F1a type OfficialBotSettingPlatform definition"
grep -n -A3 "OfficialBotSettingPlatform =" "$SS" | head -12
echo "###F1b resolveOfficialBotCredentials region"
R1=$(grep -n "export async function resolveOfficialBotCredentials" "$SS" | head -1 | cut -d: -f1)
if [ -n "${R1:-}" ]; then S=$((R1-55)); E=$((R1+50)); awk -v s="$S" -v e="$E" 'NR>=s&&NR<=e{printf "%d: %s\n",NR,$0}' "$SS"; fi
echo "###F1c resolveOfficialWebhookSecret region"
R2=$(grep -n "export async function resolveOfficialWebhookSecret" "$SS" | head -1 | cut -d: -f1)
if [ -n "${R2:-}" ]; then S=$((R2-3)); E=$((R2+25)); awk -v s="$S" -v e="$E" 'NR>=s&&NR<=e{printf "%d: %s\n",NR,$0}' "$SS"; fi
echo "###F1d storage functions location"
grep -rn "function getOfficialBotsSettings\|function putOfficialBotsSettings" "$APP/src" --include='*.ts' | head -6
GBF=$(grep -rln "function getOfficialBotsSettings" "$APP/src" --include='*.ts' | head -1)
if [ -n "${GBF:-}" ]; then
  echo "###F1e getOfficialBotsSettings region ($GBF)"
  GBL=$(grep -n "function getOfficialBotsSettings" "$GBF" | head -1 | cut -d: -f1); S=$((GBL-5)); E=$((GBL+55))
  awk -v s="$S" -v e="$E" 'NR>=s&&NR<=e{printf "%d: %s\n",NR,$0}' "$GBF"
fi
PBF=$(grep -rln "function putOfficialBotsSettings" "$APP/src" --include='*.ts' | head -1)
if [ -n "${PBF:-}" ]; then
  echo "###F1f putOfficialBotsSettings region ($PBF)"
  PBL=$(grep -n "function putOfficialBotsSettings" "$PBF" | head -1 | cut -d: -f1); S=$((PBL-5)); E=$((PBL+95))
  awk -v s="$S" -v e="$E" 'NR>=s&&NR<=e{printf "%d: %s\n",NR,$0}' "$PBF"
fi

echo "###F2 official-bot.service 105-330 (extractors + reply + private handler)"
awk 'NR>=105 && NR<=330 {printf "%d: %s\n", NR, $0}' "$OBS"
echo "###F3 official-bot.service 330-545 (bind + channel_post)"
awk 'NR>=330 && NR<=545 {printf "%d: %s\n", NR, $0}' "$OBS"

echo "###F4 channel.routes 1-110"
awk 'NR>=1 && NR<=110 {printf "%d: %s\n", NR, $0}' "$CRT"

echo "###F5 channel.service: symbols"
grep -n "rubika\|discovery\|Discovery\|normalizeChannelRef" "$CSR" | head -30
FRL=$(grep -n "rubika" "$CSR" | head -1 | cut -d: -f1)
if [ -n "${FRL:-}" ]; then S=$((FRL-15)); E=$((FRL+120)); echo "###F5a first rubika region $S-$E"
  awk -v s="$S" -v e="$E" 'NR>=s&&NR<=e{printf "%d: %s\n",NR,$0}' "$CSR"; fi
NCR=$(grep -n "export function normalizeChannelRef" "$CSR" | head -1 | cut -d: -f1)
if [ -n "${NCR:-}" ]; then S=$((NCR-3)); E=$((NCR+35)); echo "###F5b normalizeChannelRef region"
  awk -v s="$S" -v e="$E" 'NR>=s&&NR<=e{printf "%d: %s\n",NR,$0}' "$CSR"; fi

echo "###F6 admin.routes 455-530 (current register routes post-faz3d)"
awk 'NR>=455 && NR<=530 {printf "%d: %s\n", NR, $0}' "$APP/src/modules/admin/admin.routes.ts"
echo "###F7 admin.routes imports 30-90"
awk 'NR>=30 && NR<=90 {printf "%d: %s\n", NR, $0}' "$APP/src/modules/admin/admin.routes.ts"

echo "###F8 AdminSettingsOfficialBots.tsx FULL"
awk 'NR<=520 {printf "%d: %s\n", NR, $0}' "$FE/src/pages/admin/AdminSettingsOfficialBots.tsx"

echo "###F9 Channels.tsx: symbols"
grep -n "rubika\|official\|availability\|discovery\|botUsername\|t\.me\|bale" "$FE/src/pages/dashboard/Channels.tsx" | head -35
FRL=$(grep -n "rubika" "$FE/src/pages/dashboard/Channels.tsx" | head -1 | cut -d: -f1)
if [ -n "${FRL:-}" ]; then S=$((FRL-40)); E=$((FRL+70)); echo "###F9a Channels rubika card region $S-$E"
  awk -v s="$S" -v e="$E" 'NR>=s&&NR<=e{printf "%d: %s\n",NR,$0}' "$FE/src/pages/dashboard/Channels.tsx"; fi
AVL=$(grep -n "availability\|botUsername" "$FE/src/pages/dashboard/Channels.tsx" | head -1 | cut -d: -f1)
if [ -n "${AVL:-}" ]; then S=$((AVL-25)); E=$((AVL+60)); echo "###F9b Channels availability region"
  awk -v s="$S" -v e="$E" 'NR>=s&&NR<=e{printf "%d: %s\n",NR,$0}' "$FE/src/pages/dashboard/Channels.tsx"; fi

echo "###F10 WooCommerce.tsx (up to 180)"
awk 'NR<=180 {printf "%d: %s\n", NR, $0}' "$FE/src/pages/dashboard/WooCommerce.tsx"

echo "###F11 Layout.tsx (up to 230)"
awk 'NR<=230 {printf "%d: %s\n", NR, $0}' "$FE/src/layouts/Layout.tsx"

echo "###F12 Help.tsx head 90"
awk 'NR<=90 {printf "%d: %s\n", NR, $0}' "$FE/src/pages/dashboard/Help.tsx"

echo "###F13 App.tsx 55-150 (dashboard routes)"
awk 'NR>=55 && NR<=150 {printf "%d: %s\n", NR, $0}' "$FE/src/App.tsx"

echo "###F14 FE package.json"
cat "$FE/package.json"

echo "###F15 FE greps"
grep -rn "availability\|botUsername" "$FE/src" --include='*.tsx' --include='*.ts' | grep -v "pages/dashboard/Channels.tsx" | head -15
echo '--- generic error message source ---'
grep -rn "پاسخ دریافتی" "$FE/src" | head -5
echo '--- rubika link patterns in FE ---'
grep -rn "rubika.ir" "$FE/src" | head -10

echo "###F16 wordpress/woocommerce backend modules"
grep -rln -i "wordpress\|woocommerce" "$APP/src" --include='*.ts' | grep -v "\.test\." | head -8
WMF=$(grep -rln -i "woocommerce" "$APP/src" --include='*.ts' | grep -v "\.test\." | head -1)
if [ -n "${WMF:-}" ]; then echo "###F16a module head 130: $WMF"
  awk 'NR<=130 {printf "%d: %s\n", NR, $0}' "$WMF"; fi

echo "###F17 .htaccess + deep-link check"
cat "$PUB/.htaccess" 2>/dev/null | head -80
for u in "/" "/dashboard" "/dashboard/channels" "/dashboard/admin/settings/official-bots" "/login"; do
  code=$(curl -s -o /dev/null -w '%{http_code}' "https://postyarhub.ir$u")
  echo "deep-link $u -> $code"
done

echo "###F18 AdminLayout.tsx head 70"
awk 'NR<=70 {printf "%d: %s\n", NR, $0}' "$FE/src/layouts/AdminLayout.tsx" 2>/dev/null

echo "###F19 api client locate + head"
ACF=$(grep -rln "پاسخ دریافتی" "$FE/src" 2>/dev/null | head -1)
if [ -z "${ACF:-}" ]; then ACF=$(grep -rln "success" "$FE/src/lib" "$FE/src/api" "$FE/src/core" 2>/dev/null | head -1); fi
echo "api client file: ${ACF:-not-found}"
if [ -n "${ACF:-}" ]; then awk 'NR<=120 {printf "%d: %s\n", NR, $0}' "$ACF"; fi
} 2>&1 | tee "$OUT"

echo "dump saved: $OUT ($(wc -l < "$OUT") lines)"
echo '=== faz4 DONE — خروجی را کامل بفرست ==='
