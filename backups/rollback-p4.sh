#!/usr/bin/env bash
# PostYar P4 rollback — restores everything deploy-p4.sh backed up.
# Uses ${APP_HOME}/backups/p4-broadcast-history-LATEST (written by deploy-p4.sh).
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_HOME="${POSTYAR_HOME:-${HOME}/postelrobbal}"
PUBLIC_HTML="${PUBLIC_HTML:-${HOME}/public_html}"
DRY_RUN=0
[ "${1:-}" = "--dry-run" ] && DRY_RUN=1

say()  { printf '\n== %s\n' "$*"; }
ok()   { printf '  ok: %s\n' "$*"; }
fail() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }

say "PostYar P4 rollback — APP_HOME: ${APP_HOME} | PUBLIC_HTML: ${PUBLIC_HTML}$([ "${DRY_RUN}" -eq 1 ] && echo ' (DRY RUN)')"

[ -f "${APP_HOME}/backups/p4-broadcast-history-LATEST" ] || fail "no P4 backup marker found (${APP_HOME}/backups/p4-broadcast-history-LATEST)"
TS="$(cat "${APP_HOME}/backups/p4-broadcast-history-LATEST")"
BK="${APP_HOME}/backups/p4-broadcast-history-${TS}"
[ -d "${BK}" ] || fail "backup dir missing: ${BK}"

say "Restoring from ${BK}"

# Backend dist + src (only the files that existed pre-P4 are in the backup)
if [ -d "${BK}/app" ]; then
  find "${BK}/app" -type f | while IFS= read -r f; do
    rel="${f#"${BK}/"}"
    if [ "${DRY_RUN}" -eq 1 ]; then
      echo "  (dry run) would restore: ${rel}"
    else
      mkdir -p "${APP_HOME}/$(dirname "${rel}")"
      install -m 644 "${f}" "${APP_HOME}/${rel}"
      ok "restored: ${rel}"
    fi
  done
fi

# Frontend: index.html + any differing assets
if [ -f "${BK}/public_html/index.html" ]; then
  if [ "${DRY_RUN}" -eq 1 ]; then
    echo "  (dry run) would restore: index.html"
  else
    install -m 644 "${BK}/public_html/index.html" "${PUBLIC_HTML}/index.html"
    ok "restored: index.html"
  fi
fi
if [ -d "${BK}/public_html/assets" ]; then
  find "${BK}/public_html/assets" -type f | while IFS= read -r f; do
    rel="${f#"${BK}/"}"
    rel="${rel#public_html/}"
    if [ "${DRY_RUN}" -eq 1 ]; then
      echo "  (dry run) would restore: public_html/${rel}"
    else
      install -m 644 "${f}" "${PUBLIC_HTML}/${rel}"
      ok "restored: public_html/${rel}"
    fi
  done
fi

if [ "${DRY_RUN}" -eq 1 ]; then
  say "DRY RUN finished — nothing was modified."
  exit 0
fi

# Passenger restart so the restored backend code takes effect
mkdir -p "${APP_HOME}/api/tmp"
touch "${APP_HOME}/api/tmp/restart.txt"
ok "touched ${APP_HOME}/api/tmp/restart.txt (Passenger restart)"

# NOTE: the two genuinely NEW backend files (broadcast-history.service.js/.ts)
# are left in place after rollback — the restored admin.routes.js no longer
# imports them, so they are inert. Remove manually if you want a pristine tree:
#   rm "${APP_HOME}/app/dist/modules/admin/broadcast-history.service.js"
#   rm "${APP_HOME}/app/src/modules/admin/broadcast-history.service.ts"
