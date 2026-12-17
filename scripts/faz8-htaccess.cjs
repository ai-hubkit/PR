'use strict';
const fs = require('fs');
const f = process.argv[2];
let s = fs.readFileSync(f, 'utf8');
let n = 0;
const pairs = [
  ['settings|support|help|surveys))/?$ /index.html [L]', 'settings|support|help|feedback|surveys))/?$ /index.html [L]'],
  ['referral|security))?))?/?$ /index.html [L]', 'referral|security|official-bots))?))?/?$ /index.html [L]'],
];
for (const [a, b] of pairs) {
  if (s.indexOf(b) !== -1) { console.log('htaccess: قبلاً پچ شده — ' + b.slice(0, 44)); continue; }
  const c = s.split(a).length - 1;
  if (c !== 1) { console.log('htaccess: لنگر یافت نشد (رد شد) — ' + a.slice(0, 44)); continue; }
  s = s.split(a).join(b); n++;
}
const ANCHOR = '# Unknown non-file/non-directory routes must not silently return the homepage with HTTP 200.';
const FALLBACK = [
  '',
  '  # faz8: explicit SPA deep-links (idempotent — پیش از catch-all 404)',
  '  RewriteCond %{REQUEST_FILENAME} !-f',
  '  RewriteCond %{REQUEST_FILENAME} !-d',
  '  RewriteRule ^dashboard/feedback/?$ /index.html [L]',
  '  RewriteCond %{REQUEST_FILENAME} !-f',
  '  RewriteCond %{REQUEST_FILENAME} !-d',
  '  RewriteRule ^dashboard/admin/settings/official-bots/?$ /index.html [L]',
].join('\n');
if (s.indexOf('faz8: explicit SPA deep-links') !== -1) {
  console.log('htaccess: fallback قبلاً موجود است');
} else if (s.indexOf(ANCHOR) === -1) {
  console.log('htaccess: لنگر fallback یافت نشد');
} else {
  s = s.replace(ANCHOR, ANCHOR + FALLBACK);
  n++;
}
fs.writeFileSync(f, s);
console.log('htaccess patched:', n);
