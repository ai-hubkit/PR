'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = process.argv[2] || '';
const ASSETS = process.argv[3] || '';
const FILESOUT = process.argv[4] || '';
const OPSOUT = process.argv[5] || '';
const FE = path.join(ROOT, 'frontend');

const CHS = path.join(FE, 'src/pages/dashboard/Channels.tsx');
const BOTS = path.join(FE, 'src/pages/dashboard/Bots.tsx');
const WOO = path.join(FE, 'src/pages/dashboard/WooCommerce.tsx');
const POSTNEW = path.join(FE, 'src/pages/dashboard/PostNew.tsx');
const DASH = path.join(FE, 'src/pages/dashboard/Dashboard.tsx');
const OCC = path.join(FE, 'src/components/OtherChannelsCard.tsx');
const OBT = path.join(FE, 'src/components/OnboardingTour.tsx');

const FILES = [];
const OPSLOG = [];
let APPLIED = 0, SKIPPED = 0, MISS = 0;
function say(s) { console.log(s); OPSLOG.push(s); }
function rd(p) { try { return fs.readFileSync(p, 'utf8'); } catch (e) { return null; } }
function wr(p, c) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, c); }
function relOf(f, base) { return path.relative(base, f).split(path.sep).join('/'); }
function markFe(f) { const k = 'fe|' + relOf(f, FE); if (FILES.indexOf(k) === -1) FILES.push(k); }

function replaceOnce(f, oldStr, newStr, label, idem) {
  const c = rd(f);
  if (c === null) { say('MISS    ' + label + ' — فایل یافت نشد: ' + relOf(f, FE)); MISS++; return false; }
  if (idem && c.indexOf(idem) !== -1) { say('SKIP    ' + label + ' — قبلاً اعمال'); SKIPPED++; return true; }
  const n = c.split(oldStr).length - 1;
  if (n !== 1) { say('MISS    ' + label + ' — لنگر ' + n + ' بار یافت شد (باید دقیقاً ۱ باشد)'); MISS++; return false; }
  wr(f, c.replace(oldStr, newStr));
  markFe(f);
  say('APPLIED ' + label + ' — ' + relOf(f, FE)); APPLIED++;
  return true;
}
function writeAsset(f, assetName, label, idemMarker) {
  const body = rd(path.join(ASSETS, assetName));
  if (!body) { say('MISS    ' + label + ' — asset یافت نشد: ' + assetName); MISS++; return false; }
  const cur = rd(f);
  if (cur !== null && idemMarker && cur.indexOf(idemMarker) !== -1) { say('SKIP    ' + label + ' — قبلاً اعمال'); SKIPPED++; return true; }
  wr(f, body);
  markFe(f);
  say('APPLIED ' + label + ' — ' + relOf(f, FE)); APPLIED++;
  return true;
}

// ============================ FRONTEND ============================

// 1) کارت «ایتا و واتساپ» — حذف کامل ارجاع به پنل مدیریت (متن + دکمهٔ ADMIN_SETTINGS_URL)
writeAsset(OCC, 'OtherChannelsCard.tsx', 'fe:occ-no-admin-ref', 'توسط تیم پُست‌یار انجام می‌شود');

// 2) تور آموزشی — بازنویسی کامل به سبک Spotlight حرفه‌ای (per-page)
writeAsset(OBT, 'OnboardingTour.tsx', 'fe:tour-spotlight', 'postyar.tour.v2.seen');

// 3) data-tour روی عناصر هدف صفحات
replaceOnce(CHS,
  '<Button onClick={openModal}>+ اتصال کانال جدید</Button>',
  '<Button data-tour="chs-new" onClick={openModal}>+ اتصال کانال جدید</Button>',
  'fe:chs-new-tour', 'data-tour="chs-new"');
replaceOnce(CHS,
  '<RubikaConnectCard />',
  '<div data-tour="chs-rubika-card"><RubikaConnectCard /></div>',
  'fe:chs-rubika-tour', 'data-tour="chs-rubika-card"');
replaceOnce(CHS,
  '<OtherChannelsCard />',
  '<div data-tour="chs-other"><OtherChannelsCard /></div>',
  'fe:chs-other-tour', 'data-tour="chs-other"');
replaceOnce(BOTS,
  '<Button onClick={() => setAddOpen(true)}>+ اتصال ربات جدید</Button>',
  '<Button data-tour="bots-new" onClick={() => setAddOpen(true)}>+ اتصال ربات جدید</Button>',
  'fe:bots-new-tour', 'data-tour="bots-new"');
replaceOnce(WOO,
  '<Button onClick={()=>setConnectOpen(true)}>+ اتصال سایت</Button>',
  '<Button data-tour="woo-connect" onClick={()=>setConnectOpen(true)}>+ اتصال سایت</Button>',
  'fe:woo-connect-tour', 'data-tour="woo-connect"');
replaceOnce(WOO,
  '<PluginDownloadCard />',
  '<div data-tour="woo-plugin"><PluginDownloadCard /></div>',
  'fe:woo-plugin-tour', 'data-tour="woo-plugin"');
replaceOnce(POSTNEW,
  '<Button onClick={() => void publishNow()} loading={publishing}>🚀 انتشار فوری</Button>',
  '<Button data-tour="post-publish" onClick={() => void publishNow()} loading={publishing}>🚀 انتشار فوری</Button>',
  'fe:post-publish-tour', 'data-tour="post-publish"');
replaceOnce(POSTNEW,
  '<Button variant="soft" onClick={() => void schedule()} loading={scheduling}>',
  '<Button data-tour="post-schedule" variant="soft" onClick={() => void schedule()} loading={scheduling}>',
  'fe:post-schedule-tour', 'data-tour="post-schedule"');
replaceOnce(DASH,
  '<h1 style={{ fontSize: \'clamp(18px, 2.5vw, 22px)\', fontWeight: 900, margin: 0, color: \'var(--text)\' }}>',
  '<h1 data-tour="dash-welcome" style={{ fontSize: \'clamp(18px, 2.5vw, 22px)\', fontWeight: 900, margin: 0, color: \'var(--text)\' }}>',
  'fe:dash-welcome-tour', 'data-tour="dash-welcome"');

// ============================ finalize ============================
if (FILESOUT) fs.writeFileSync(FILESOUT, FILES.join('\n') + '\n');
if (OPSOUT) fs.writeFileSync(OPSOUT, OPSLOG.join('\n') + '\n');
say('--- faz8: پایان — APPLIED=' + APPLIED + ' SKIP=' + SKIPPED + ' MISS=' + MISS);
if (MISS > 0) process.exit(2);
process.exit(0);
