'use strict';
const fs = require('fs');
const path = require('path');
const envFile = process.argv[2];
const mysql2Dir = process.argv[3];
const raw = fs.readFileSync(envFile, 'utf8');
const kv = {};
for (const line of raw.split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
  if (!m) continue;
  let v = m[2].trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
  if (v !== '') kv[m[1]] = v;
}
let cfg = null;
const pick = (...keys) => { for (const k of keys) if (kv[k]) return kv[k]; return undefined; };
if (kv.DATABASE_URL || kv.MYSQL_URL || kv.MYSQL_DSN) {
  try {
    const u = new URL(kv.DATABASE_URL || kv.MYSQL_URL || kv.MYSQL_DSN);
    cfg = { host: u.hostname, port: Number(u.port) || 3306, user: decodeURIComponent(u.username), password: decodeURIComponent(u.password), database: decodeURIComponent(u.pathname.replace(/^\//, '')) };
  } catch { cfg = null; }
}
if (!cfg) {
  const host = pick('DB_HOST', 'MYSQL_HOST');
  const user = pick('DB_USER', 'MYSQL_USER', 'DB_USERNAME', 'MYSQL_USERNAME');
  const pass = pick('DB_PASSWORD', 'MYSQL_PASSWORD', 'DB_PASS', 'MYSQL_PASS');
  const db = pick('DB_NAME', 'DB_DATABASE', 'MYSQL_DATABASE', 'MYSQL_DB');
  if (host && user && db) cfg = { host, port: Number(pick('DB_PORT', 'MYSQL_PORT')) || 3306, user, password: pass || '', database: db };
}
if (!cfg) { console.log('ALTER SKIP: متغیرهای اتصال دیتابیس شناسایی نشدند'); process.exit(0); }
const mysql = require(path.join(mysql2Dir, 'promise'));
(async () => {
  const conn = await mysql.createConnection(cfg);
  const [cols] = await conn.query("SHOW COLUMNS FROM `official_bot_bindings` LIKE 'platform'");
  if (!cols.length) { console.log('ALTER SKIP: ستون platform یافت نشد'); await conn.end(); return; }
  const type = String((cols[0] && cols[0].Type) || '');
  if (/rubika/i.test(type)) { console.log('ALTER SKIP: ستون platform قبلاً rubika دارد (' + type + ')'); await conn.end(); return; }
  const nullable = String((cols[0] && cols[0].Null) || 'NO') === 'YES';
  const nn = nullable ? '' : ' NOT NULL';
  await conn.query("ALTER TABLE `official_bot_bindings` MODIFY COLUMN `platform` ENUM('telegram','bale','rubika')" + nn);
  const [after] = await conn.query("SHOW COLUMNS FROM `official_bot_bindings` LIKE 'platform'");
  console.log('ALTER OK: platform -> ' + String((after[0] && after[0].Type) || '?') + (nullable ? ' (NULL)' : ' (NOT NULL)'));
  await conn.end();
})().catch((e) => { console.log('ALTER FAIL: ' + String((e && e.message) || e).slice(0, 200)); process.exit(1); });
