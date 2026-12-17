'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = process.argv[2] || '';
const ASSETS = process.argv[3] || '';
const WPZIP_SRC = process.argv[4] || '';
const FILESOUT = process.argv[5] || '';
const OPSOUT = process.argv[6] || '';
const APP = path.join(ROOT, 'app');
const FE = path.join(ROOT, 'frontend');

const SS = path.join(APP, 'src/modules/admin/system-settings.service.ts');
const ENVF = path.join(APP, 'src/config/env.ts');
const OBSF = path.join(APP, 'src/modules/channels/official-bot.service.ts');
const CRTF = path.join(APP, 'src/modules/channels/channel.routes.ts');
const ADRF = path.join(APP, 'src/modules/admin/admin.routes.ts');
const SCHF = path.join(APP, 'src/db/schema.ts');
const WPRF = path.join(APP, 'src/modules/wordpress/wordpress.routes.ts');
const CHS = path.join(FE, 'src/pages/dashboard/Channels.tsx');
const WOO = path.join(FE, 'src/pages/dashboard/WooCommerce.tsx');
const LAY = path.join(FE, 'src/layouts/Layout.tsx');
const SHR = path.join(FE, 'src/pages/admin/shared.tsx');

const FILES = [];
const OPSLOG = [];
let APPLIED = 0, SKIPPED = 0, MISS = 0;
function say(s) { console.log(s); OPSLOG.push(s); }
function rd(p) { try { return fs.readFileSync(p, 'utf8'); } catch (e) { return null; } }
function wr(p, c) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, c); }
function relOf(f, base) { return path.relative(base, f).split(path.sep).join('/'); }
function depthClose(c, openIdx) {
  let d = 0;
  for (let i = openIdx; i < c.length; i++) {
    if (c[i] === '{') d++;
    else if (c[i] === '}') { d--; if (d === 0) return i; }
  }
  return -1;
}
function markBe(f) { const k = 'be|' + relOf(f, APP); if (FILES.indexOf(k) === -1) FILES.push(k); }
function markFe(f) { const k = 'fe|' + relOf(f, FE); if (FILES.indexOf(k) === -1) FILES.push(k); }

const state = new Map();
function src(f) { return state.has(f) ? state.get(f) : rd(f); }
function commit(f, c) { state.set(f, c); wr(f, c); }

function replaceOnce(f, oldStr, newStr, label, idem) {
  const c = src(f);
  if (c === null) { say('MISS    ' + label + ' — فایل یافت نشد: ' + relOf(f, ROOT)); MISS++; return false; }
  if (idem && c.indexOf(idem) !== -1) { say('SKIP    ' + label + ' — قبلاً اعمال'); SKIPPED++; return true; }
  const n = c.split(oldStr).length - 1;
  if (n !== 1) { say('MISS    ' + label + ' — لنگر ' + n + ' بار یافت شد (باید دقیقاً ۱ باشد)'); MISS++; return false; }
  commit(f, c.replace(oldStr, newStr));
  if (f.indexOf(APP) === 0) markBe(f); else if (f.indexOf(FE) === 0) markFe(f);
  say('APPLIED ' + label + ' — ' + relOf(f, ROOT)); APPLIED++;
  return true;
}
function insertAfter(f, anchor, text, label, idem) { return replaceOnce(f, anchor, anchor + text, label, idem); }
function insertBefore(f, anchor, text, label, idem) { return replaceOnce(f, anchor, text + anchor, label, idem); }
function insertAfterImports(f, snippet, label, idem) {
  const c = src(f);
  if (c === null) { say('MISS    ' + label + ' — فایل یافت نشد'); MISS++; return false; }
  if (idem && c.indexOf(idem) !== -1) { say('SKIP    ' + label + ' — قبلاً اعمال'); SKIPPED++; return true; }
  const lines = c.split('\n');
  let last = -1;
  for (let i = 0; i < lines.length; i++) { if (/^\s*import\s/.test(lines[i])) last = i; }
  if (last < 0) { say('MISS    ' + label + ' — ایمپورتی یافت نشد'); MISS++; return false; }
  lines.splice(last + 1, 0, snippet);
  commit(f, lines.join('\n'));
  if (f.indexOf(FE) === 0) markFe(f); else markBe(f);
  say('APPLIED ' + label + ' — ' + relOf(f, ROOT)); APPLIED++;
  return true;
}

// ============================ BACKEND ============================

// 1) تنظیمات ربات رسمی — باز و بستهٔ کامل rubika (رفع ریشهٔ TS2353)
replaceOnce(SS,
  "const OFFICIAL_BOT_SETTING_PLATFORMS = ['telegram', 'bale'] as const;",
  "const OFFICIAL_BOT_SETTING_PLATFORMS = ['telegram', 'bale', 'rubika'] as const;",
  'be:settings-const', "OFFICIAL_BOT_SETTING_PLATFORMS = ['telegram', 'bale', 'rubika']");
replaceOnce(SS,
  'export interface OfficialBotsSettingsDto {\n  telegram: OfficialBotPlatformSettingsDto;\n  bale: OfficialBotPlatformSettingsDto;\n',
  'export interface OfficialBotsSettingsDto {\n  telegram: OfficialBotPlatformSettingsDto;\n  bale: OfficialBotPlatformSettingsDto;\n  rubika: OfficialBotPlatformSettingsDto;\n',
  'be:settings-dto-interface', 'rubika: OfficialBotPlatformSettingsDto;');
replaceOnce(SS,
  '  bale?: { enabled?: boolean; username?: string | null; token?: string | null };\n  webhookSecret?: string | null;',
  '  bale?: { enabled?: boolean; username?: string | null; token?: string | null };\n  rubika?: { enabled?: boolean; username?: string | null; token?: string | null };\n  webhookSecret?: string | null;',
  'be:settings-patch-interface', 'rubika?: { enabled?: boolean');
replaceOnce(SS,
  "    bale: officialPlatformDto(stored, 'bale'),\n",
  "    bale: officialPlatformDto(stored, 'bale'),\n    rubika: officialPlatformDto(stored, 'rubika'),\n",
  'be:settings-get-rubika', "rubika: officialPlatformDto(stored, 'rubika')");
replaceOnce(SS,
  "  const envToken = platform === 'telegram' ? env.OFFICIAL_BOT_TELEGRAM_TOKEN : env.OFFICIAL_BOT_BALE_TOKEN;",
  "  const envToken = platform === 'telegram' ? env.OFFICIAL_BOT_TELEGRAM_TOKEN : platform === 'rubika' ? env.RUBIKA_OFFICIAL_BOT_TOKEN : env.OFFICIAL_BOT_BALE_TOKEN;",
  'be:settings-env-token', 'env.RUBIKA_OFFICIAL_BOT_TOKEN');
replaceOnce(SS,
  "  const raw = platform === 'telegram' ? env.OFFICIAL_BOT_TELEGRAM_USERNAME : env.OFFICIAL_BOT_BALE_USERNAME;",
  "  const raw = platform === 'telegram' ? env.OFFICIAL_BOT_TELEGRAM_USERNAME : platform === 'rubika' ? env.RUBIKA_OFFICIAL_BOT_USERNAME : env.OFFICIAL_BOT_BALE_USERNAME;",
  'be:settings-env-username', 'env.RUBIKA_OFFICIAL_BOT_USERNAME');

// 2) env.ts — کلیدهای محیطی روبیکا
insertAfter(ENVF,
  '  OFFICIAL_BOT_BALE_USERNAME: optionalNonEmpty(z.string().regex(/^@?[A-Za-z0-9_]{4,64}$/)),\n',
  '  RUBIKA_OFFICIAL_BOT_TOKEN: optionalNonEmpty(z.string().min(20)),\n  RUBIKA_OFFICIAL_BOT_USERNAME: optionalNonEmpty(z.string().regex(/^@?[A-Za-z0-9_]{4,64}$/)),\n',
  'be:env-rubika-keys', 'RUBIKA_OFFICIAL_BOT_TOKEN');

// 3) official-bot.service.ts — پلتفرم روبیکا
replaceOnce(OBSF,
  "export type OfficialBotPlatform = 'telegram' | 'bale';",
  "export type OfficialBotPlatform = 'telegram' | 'bale' | 'rubika';",
  'be:obs-platform-type', "OfficialBotPlatform = 'telegram' | 'bale' | 'rubika'");
replaceOnce(OBSF,
  "const SUPPORTED_PLATFORMS: readonly OfficialBotPlatform[] = ['telegram', 'bale'];",
  "const SUPPORTED_PLATFORMS: readonly OfficialBotPlatform[] = ['telegram', 'bale', 'rubika'];",
  'be:obs-supported-const', "SUPPORTED_PLATFORMS: readonly OfficialBotPlatform[] = ['telegram', 'bale', 'rubika']");
replaceOnce(OBSF,
  "'اتصال با ربات رسمی فقط برای تلگرام و بله در دسترس است.'",
  "'اتصال با ربات رسمی فقط برای تلگرام، بله و روبیکا در دسترس است.'",
  'be:obs-err-message', 'تلگرام، بله و روبیکا در دسترس');

// 4) استخراج‌کنندهٔ رویداد روبیکا (نرمال‌سازی شکل تخت rubika به شکل داخلی)
insertBefore(OBSF,
  'async function handlePrivateMessage(platform: OfficialBotPlatform, message: NonNullable<ReturnType<typeof extractPrivateMessage>>): Promise<boolean> {',
  [
    'export function extractRubikaUpdate(body: unknown): {',
    '  chatId: string;',
    '  text: string;',
    '  type: string | null;',
    '  forwardFromChat: { id: string; title: string | null; username: string | null } | null;',
    '} | null {',
    '  // رویدادهای روبیکا شکل تخت دارند ({ chat_id, type, text, ... }) و بعضی',
    '  // تحویل‌ها پیام را داخل data می‌پیچند. نرمال‌سازی متراکنش — هرگز برای',
    '  // شکل‌های ناشناخته خطا نمی‌اندازد (گیرنده باید ack کند نه retry-loop).',
    '  if (!body || typeof body !== \'object\') return null;',
    '  const obj = body as Record<string, unknown>;',
    "  const inner = (obj.data && typeof obj.data === 'object' ? obj.data : obj) as Record<string, unknown>;",
    "  const chatId = typeof inner.chat_id === 'string' || typeof inner.chat_id === 'number' ? String(inner.chat_id) : null;",
    "  if (!chatId || chatId.trim() === '') return null;",
    "  const text = typeof inner.text === 'string' ? inner.text : '';",
    "  const type = typeof inner.type === 'string' ? inner.type : null;",
    "  const forwardRaw = (inner.forwarded_from ?? inner.forward_from ?? null) as unknown;",
    '  let forwardFromChat: { id: string; title: string | null; username: string | null } | null = null;',
    "  const fObj = (forwardRaw && typeof forwardRaw === 'object' ? forwardRaw : null) as Record<string, unknown> | null;",
    '  const fIdFromObj = fObj',
    "    ? typeof fObj.chat_id === 'string' || typeof fObj.chat_id === 'number'",
    '      ? String(fObj.chat_id)',
    "      : typeof fObj.id === 'string' || typeof fObj.id === 'number'",
    '        ? String(fObj.id)',
    '        : null',
    '    : null;',
    "  const fId = fIdFromObj ?? (typeof forwardRaw === 'string' && forwardRaw.trim() !== '' ? forwardRaw.trim() : null);",
    '  if (fId) {',
    '    forwardFromChat = {',
    "      id: fId,",
    "      title: fObj && typeof fObj.title === 'string' ? fObj.title : null,",
    "      username: fObj && typeof fObj.username === 'string' ? fObj.username : null,",
    '    };',
    '  }',
    '  return { chatId: chatId.trim(), text, type, forwardFromChat };',
    '}',
    '',
    '',
  ].join('\n'),
  'be:obs-rubika-extractor', 'function extractRubikaUpdate');

// 5) شاخهٔ پردازش رویداد روبیکا در handleOfficialBotUpdate
insertBefore(OBSF,
  '  const privateMessage = extractPrivateMessage(body);',
  [
    '  if (platform === \'rubika\') {',
    '    // رویدادهای روبیکا شکل مخصوص خود را دارند؛ نرمال‌سازی می‌شوند تا همان',
    '    // ماشین حالت BIND/DISCOVERY ربات رسمی برای روبیکا اجرا شود.',
    '    const rubikaUpdate = extractRubikaUpdate(body);',
    '    if (!rubikaUpdate) return false;',
    '    const isChannel = rubikaUpdate.type !== null && /channel/i.test(rubikaUpdate.type);',
    '    if (isChannel) {',
    '      return handleChannelPost(platform, { chatId: rubikaUpdate.chatId, title: null, username: null, type: rubikaUpdate.type, text: rubikaUpdate.text });',
    '    }',
    '    return handlePrivateMessage(platform, {',
    '      chatId: rubikaUpdate.chatId,',
    '      userId: rubikaUpdate.chatId, // در روبیکا شناسهٔ گفتگوی خصوصی همان شناسهٔ کاربر است',
    '      text: rubikaUpdate.text,',
    '      forwardFromChat: rubikaUpdate.forwardFromChat,',
    '    });',
    '  }',
    '',
  ].join('\n'),
  'be:obs-rubika-handle-branch', 'extractRubikaUpdate(body)');

// 6) ثبت وب‌هوک روبیکا با updateBotEndpoints
replaceOnce(OBSF,
  "type OfficialWebhookPlatform = 'telegram' | 'bale';",
  "type OfficialWebhookPlatform = 'telegram' | 'bale' | 'rubika';",
  'be:obs-webhook-platform-type', "OfficialWebhookPlatform = 'telegram' | 'bale' | 'rubika'");
insertAfter(OBSF,
  "  bale: 'https://tapi.bale.ai',\n",
  "  rubika: 'https://botapi.rubika.ir/v3',\n",
  'be:obs-api-base-map', "rubika: 'https://botapi.rubika.ir/v3',");
insertAfter(OBSF,
  "  const webhookUrl = base + '/api/v1/webhooks/official-bots/' + platform;\n",
  [
    '  if (platform === \'rubika\') {',
    '    // روبیکا از setWebhook تلگرامی استفاده نمی‌کند؛ ثبت با updateBotEndpoints',
    '    const rubikaApi = \'https://botapi.rubika.ir/v3/\' + encodeURIComponent(creds.token) + \'/updateBotEndpoints\';',
    '    const rubikaRes = await fetch(rubikaApi, {',
    "      method: 'POST',",
    "      headers: { 'content-type': 'application/json' },",
    "      body: JSON.stringify({ url: webhookUrl, type: 'ReceiveUpdate' }),",
    '    });',
    '    const rubikaRaw = await rubikaRes.text();',
    '    let rubikaPayload: { status?: string; message?: string } | null = null;',
    '    try { rubikaPayload = JSON.parse(rubikaRaw) as { status?: string; message?: string }; } catch { rubikaPayload = null; }',
    "    const rubikaStatus = rubikaPayload && rubikaPayload.status ? String(rubikaPayload.status).toUpperCase() : null;",
    "    if (!rubikaRes.ok || (rubikaStatus !== null && rubikaStatus !== 'OK')) {",
    "      const detail = rubikaStatus ? 'status ' + rubikaStatus : 'HTTP ' + String(rubikaRes.status);",
    "      if (rubikaPayload && rubikaPayload.message) throw new Error('ثبت وب‌هوک ناموفق بود: ' + String(rubikaPayload.message).slice(0, 200));",
    "      throw new Error('ثبت وب‌هوک ناموفق بود: ' + detail);",
    '    }',
    "    return { platform, ok: true, detail: 'وب‌هوک روبیکا با updateBotEndpoints ثبت شد: ' + webhookUrl };",
    '  }',
  ].join('\n'),
  'be:obs-register-rubika', 'updateBotEndpoints');

// 7) channel.routes.ts — پذیرش روبیکا در رسمی‌بایندینگ
replaceOnce(CRTF,
  "      platform: z.enum(['telegram', 'bale']),",
  "      platform: z.enum(['telegram', 'bale', 'rubika']),",
  'be:crt-bindings-enum', "\n      platform: z.enum(['telegram', 'bale', 'rubika']),");

// 8) admin.routes.ts — whitelist وب‌هوک-رجیستر + zod روبیکا
replaceOnce(ADRF,
  "    const platform = p === 'telegram' || p === 'bale' ? p : null;",
  "    const platform = p === 'telegram' || p === 'bale' || p === 'rubika' ? p : null;",
  'be:adr-webhook-whitelist', "p === 'rubika' ? p : null");
insertAfter(ADRF,
  '    bale: z.object({\n      enabled: z.boolean().optional(),\n      username: z.string().max(100).nullable().optional(),\n      token: z.string().max(200).nullable().optional(),\n    }).optional(),\n',
  '    rubika: z.object({\n      enabled: z.boolean().optional(),\n      username: z.string().max(100).nullable().optional(),\n      token: z.string().max(200).nullable().optional(),\n    }).optional(),\n',
  'be:adr-zod-rubika', 'rubika: z.object({');

// 9) schema.ts — گشادسازی enum جدول official_bot_bindings (SCOPED به بلاک همان جدول)
(function () {
  const c = src(SCHF);
  if (c === null) { say('MISS    be:schema-bindings-enum — فایل اسکیما یافت نشد'); MISS++; return; }
  const blockAnchor = "export const officialBotBindings = mysqlTable('official_bot_bindings', {";
  const bi = c.indexOf(blockAnchor);
  if (bi < 0) { say('MISS    be:schema-bindings-enum — بلاک official_bot_bindings یافت نشد'); MISS++; return; }
  const objOpen = c.indexOf('{', bi + blockAnchor.length - 1);
  const objClose = objOpen >= 0 ? depthClose(c, objOpen) : -1;
  if (objClose < 0) { say('MISS    be:schema-bindings-enum — پایان بلاک یافت نشد'); MISS++; return; }
  const seg = c.slice(bi, objClose);
  const old = "  platform: mysqlEnum('platform', ['telegram', 'bale']).notNull(),";
  if (seg.indexOf("platform: mysqlEnum('platform', ['telegram', 'bale', 'rubika'])") !== -1) { say('SKIP    be:schema-bindings-enum — قبلاً اعمال'); SKIPPED++; return; }
  const n = seg.split(old).length - 1;
  if (n !== 1) { say('MISS    be:schema-bindings-enum — لنگر داخل بلاک ' + n + ' بار یافت شد'); MISS++; return; }
  const newSeg = seg.replace(old, "  platform: mysqlEnum('platform', ['telegram', 'bale', 'rubika']).notNull(),");
  commit(SCHF, c.slice(0, bi) + newSeg + c.slice(objClose));
  markBe(SCHF);
  say('APPLIED be:schema-bindings-enum — src/db/schema.ts (scoped به official_bot_bindings)'); APPLIED++;
})();

// 10) wordpress.routes.ts — دانلود افزونهٔ رسمی (فقط اشتراک فعال)
insertAfter(WPRF,
  "import { assertFeature, assertWithinLimit } from '../subscriptions/plan.service.js';\n",
  "import * as fsMod from 'fs';\nimport * as pathMod from 'path';\n",
  'be:wpr-imports', "fsMod");
insertBefore(WPRF,
  "  app.get('/wordpress/sites', { preHandler: [app.requireAuth] }, async (req) => {",
  [
    '  // faz7: دانلود افزونهٔ رسمی وردپرس/ووکامرس — فقط برای اشتراک فعال',
    '  app.get(\'/wordpress/plugin/download\', { preHandler: [app.requireAuth] }, async (req, reply) => {',
    '    const me = auth(req);',
    "    await assertFeature(me.id, 'woocommerce');",
    '    const candidates = [',
    "      pathMod.join(process.cwd(), 'src', 'assets', 'postyar-wordpress-plugin.zip'),",
    "      pathMod.join(process.cwd(), '..', 'wordpress-plugin', 'releases', 'postyar-wordpress-plugin-v1.8.0.zip'),",
    '    ];',
    "    let found = '';",
    '    for (const p of candidates) { try { if (fsMod.existsSync(p)) { found = p; break; } } catch { /* ignore */ } }',
    "    if (!found) throw new AppError(ERR.NOT_FOUND('فایل افزونه'));",
    '    const buf = fsMod.readFileSync(found);',
    "    reply.header('content-type', 'application/zip');",
    '    reply.header(\'content-disposition\', \'attachment; filename="postyar-wordpress-plugin.zip"\');',
    '    return reply.send(buf);',
    '  });',
    '',
    '',
  ].join('\n'),
  'be:wpr-plugin-download-route', '/wordpress/plugin/download');

// 11) کپی ZIP افزونه به assets بکند
try {
  if (WPZIP_SRC && fs.existsSync(WPZIP_SRC)) {
    const dst = path.join(APP, 'src', 'assets');
    fs.mkdirSync(dst, { recursive: true });
    fs.copyFileSync(WPZIP_SRC, path.join(dst, 'postyar-wordpress-plugin.zip'));
    markBe(path.join(dst, 'postyar-wordpress-plugin.zip'));
    say('APPLIED be:wp-plugin-zip — app/src/assets/postyar-wordpress-plugin.zip');
  } else {
    say('WARN    be:wp-plugin-zip — ZIP منبع یافت نشد (' + WPZIP_SRC + '); مسیر releases به‌عنوان جایگزین در روتر استفاده می‌شود');
  }
} catch (e) { void e; say('WARN    be:wp-plugin-zip — کپی ناموفق'); }

// ============================ FRONTEND ============================

// 12) کامپوننت‌های نو (استایل هماهنگ با پروژه — بدون Tailwind)
const compJobs = ['RubikaConnectCard.tsx', 'OtherChannelsCard.tsx', 'PluginDownloadCard.tsx', 'OnboardingTour.tsx'];
for (const name of compJobs) {
  const body = rd(path.join(ASSETS, name));
  if (!body) { say('MISS    fe:component — ' + name); MISS++; continue; }
  wr(path.join(FE, 'src', 'components', name), body);
  markFe(path.join(FE, 'src', 'components', name));
  say('APPLIED fe:component — src/components/' + name);
}
// 13) صفحهٔ ادمین ربات‌های رسمی (نسخهٔ روبیکا/ایتا/واتساپ)
const adminBlock = rd(path.join(ASSETS, 'AdminSettingsOfficialBots.fe.tsx'));
if (!adminBlock) { say('MISS    fe:admin-page — بلوک صفحهٔ ادمین یافت نشد'); MISS++; }
else {
  const cur = rd(path.join(FE, 'src/pages/admin/AdminSettingsOfficialBots.tsx'));
  if (cur && cur.indexOf('rubika: PlatformSettingsDto;') !== -1) {
    say('SKIP    fe:admin-page — نسخهٔ روبیکا موجود است');
  } else {
    wr(path.join(FE, 'src/pages/admin/AdminSettingsOfficialBots.tsx'), adminBlock);
    markFe(path.join(FE, 'src/pages/admin/AdminSettingsOfficialBots.tsx'));
    say('APPLIED fe:admin-page — src/pages/admin/AdminSettingsOfficialBots.tsx (rubika + eitaa + whatsapp)');
  }
}

// 14) Channels.tsx — مسیر رسمی روبیکا + کارت‌ها
replaceOnce(CHS,
  "interface OfficialProviderDto { platform: 'telegram' | 'bale'; available: boolean; botUsername: string | null }",
  "interface OfficialProviderDto { platform: 'telegram' | 'bale' | 'rubika'; available: boolean; botUsername: string | null }",
  'fe:chs-provider-dto', "interface OfficialProviderDto { platform: 'telegram' | 'bale' | 'rubika'");
replaceOnce(CHS,
  "interface OfficialBindingDto {\n  id: string;\n  platform: 'telegram' | 'bale';",
  "interface OfficialBindingDto {\n  id: string;\n  platform: 'telegram' | 'bale' | 'rubika';",
  'fe:chs-binding-dto', "interface OfficialBindingDto {\n  id: string;\n  platform: 'telegram' | 'bale' | 'rubika'");
replaceOnce(CHS,
  "const officialAvailable = platform !== 'rubika' && Boolean(officialProvider?.available);",
  'const officialAvailable = Boolean(officialProvider?.available);',
  'fe:chs-official-avail', 'const officialAvailable = Boolean(officialProvider?.available);');
insertAfterImports(CHS,
  "import RubikaConnectCard from '../../components/RubikaConnectCard';\nimport OtherChannelsCard from '../../components/OtherChannelsCard';",
  'fe:chs-imports', "RubikaConnectCard from '../../components/RubikaConnectCard'");
insertAfter(CHS,
  '        <Button onClick={openModal}>+ اتصال کانال جدید</Button>\n      </div>\n',
  '\n      <RubikaConnectCard />\n      <OtherChannelsCard />\n',
  'fe:chs-cards-mount', '<RubikaConnectCard />');
insertAfter(CHS,
  "        {platform === 'rubika' ? (\n          <>\n",
  [
    '            {officialAvailable && (',
    '              <div style={{ background: \'var(--surface-2)\', borderRadius: 12, padding: \'14px 15px\', marginBottom: 14, border: \'1px solid var(--border)\' }} data-faz7="rubika-official">',
    '                <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 6 }}>اتصال سریع با ربات رسمی پُست‌یار (پیشنهادی)</div>',
    '                <div style={{ fontSize: 12.5, color: \'var(--text-2)\', lineHeight: 1.9, marginBottom: 12 }}>',
    '                  بدون ساخت ربات شخصی، کانال روبیکای خود را با ربات رسمی پُست‌یار متصل کنید{officialProvider?.botUsername ? ` (ربات: ${officialProvider.botUsername})` : \'\'}.',
    '                </div>',
    '                {officialBinding ? (',
    '                  <div>',
    '                    <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 7 }}>{officialStatusText}</div>',
    '                    {officialBinding.status !== \'COMPLETED\' && officialBinding.status !== \'EXPIRED\' && officialBinding.status !== \'CANCELLED\' && (',
    '                      <div>',
    '                        <div dir="ltr" style={{ background: \'var(--surface)\', border: \'1px solid var(--border)\', borderRadius: 9, padding: \'9px 10px\', fontFamily: \'monospace\', fontSize: 13, wordBreak: \'break-word\', marginBottom: 8 }}>/start {officialBinding.connectCode}</div>',
    '                        <ol style={{ margin: \'0 0 10px\', paddingInlineStart: 20, fontSize: 12.5, lineHeight: 1.9 }}>',
    '                          <li>روی «گفتگو با ربات رسمی» بزنید و متن بالا را در آن گفتگو بفرستید.</li>',
    '                          {officialBinding.mode === \'BIND\' ? (',
    '                            <li>ربات رسمی را در کانال <strong>Admin</strong> کنید (اجازهٔ ارسال پیام)، سپس متن زیر را داخل کانال بفرستید:<br /><code dir="ltr" style={{ fontFamily: \'monospace\' }}>/postyar-connect {officialBinding.connectCode}</code></li>',
    '                          ) : (',
    '                            <li>یک پیام از کانال مورد نظر را در همان گفتگو <strong>فوروارد</strong> کنید تا شناسهٔ کانال استخراج شود.</li>',
    '                          )}',
    '                        </ol>',
    '                        <div style={{ display: \'flex\', gap: 8, flexWrap: \'wrap\' }}>',
    '                          {officialProvider?.botUsername && platform === \'rubika\' && (',
    '                            <a style={{ display: \'inline-flex\', alignItems: \'center\', borderRadius: 9, padding: \'7px 13px\', background: \'var(--surface)\', border: \'1px solid var(--border)\', color: \'var(--text)\', fontSize: 13, fontWeight: 600, textDecoration: \'none\' }} href={`https://rubika.ir/${officialProvider.botUsername.replace(/^@+/, \'\')}`} target="_blank" rel="noreferrer">گفتگو با ربات رسمی</a>',
    '                          )}',
    '                          <Button size="sm" variant="soft" onClick={() => { void navigator.clipboard?.writeText(`/start ${officialBinding.connectCode}`); toast.success(\'متن کپی شد.\'); }}>کپی متن استارت</Button>',
    '                          <Button size="sm" variant="ghost" loading={officialBusy} onClick={() => void cancelOfficialBindingAction()}>لغو درخواست</Button>',
    '                        </div>',
    '                      </div>',
    '                    )}',
    '                    {officialBinding.status === \'COMPLETED\' && officialBinding.mode === \'BIND\' && (',
    '                      <div style={{ background: \'var(--success-soft)\', color: \'var(--success)\', borderRadius: 9, padding: \'9px 11px\', fontSize: 12.5 }}>کانال «{officialBinding.channelTitle ?? \'\'}» متصل شد و آمادهٔ انتشار است.</div>',
    '                    )}',
    '                    {officialBinding.lastError && officialBinding.status !== \'COMPLETED\' && (',
    '                      <div role="alert" style={{ background: \'var(--danger-soft)\', color: \'var(--danger)\', borderRadius: 9, padding: \'9px 11px\', fontSize: 12.5, marginTop: 8 }}>{officialBinding.lastError}</div>',
    '                    )}',
    '                    {(officialBinding.status === \'EXPIRED\' || officialBinding.status === \'CANCELLED\') && (',
    '                      <Button size="sm" variant="soft" loading={officialBusy} onClick={() => setOfficialBinding(null)}>شروع دوباره</Button>',
    '                    )}',
    '                  </div>',
    '                ) : (',
    '                  <div style={{ display: \'grid\', gap: 8 }}>',
    '                    <Button onClick={() => void startOfficialBinding(\'BIND\')} loading={officialBusy}>اتصال کانال با ربات رسمی</Button>',
    '                    <Button variant="ghost" loading={officialBusy} onClick={() => void startOfficialBinding(\'DISCOVERY\')}>فقط پیدا کردن شناسهٔ کانال خصوصی (فوروارد)</Button>',
    '                    <div style={{ fontSize: 11.5, color: \'var(--text-2)\', lineHeight: 1.8 }}>',
    '                      روش دستی (شناسایی با ربات شخصی یا chat_id) همچنان در ادامهٔ همین صفحه در دسترس است.',
    '                    </div>',
    '                  </div>',
    '                )}',
    '              </div>',
    '            )}',
  ].join('\n'),
  'fe:chs-rubika-official-block', 'data-faz7="rubika-official"');
insertAfter(CHS,
  "                            <a style={{ display: 'inline-flex', alignItems: 'center', borderRadius: 9, padding: '7px 13px', background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text)', fontSize: 13, fontWeight: 600, textDecoration: 'none' }} href={`https://t.me/${officialProvider.botUsername.replace(/^@+/, '')}`} target=\"_blank\" rel=\"noreferrer\">گفتگو با ربات رسمی</a>\n                          )}\n",
  "                          {officialProvider?.botUsername && platform === 'rubika' && (\n                            <a style={{ display: 'inline-flex', alignItems: 'center', borderRadius: 9, padding: '7px 13px', background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text)', fontSize: 13, fontWeight: 600, textDecoration: 'none' }} href={`https://rubika.ir/${officialProvider.botUsername.replace(/^@+/, '')}`} target=\"_blank\" rel=\"noreferrer\">گفتگو با ربات رسمی</a>\n                          )}\n",
  'fe:chs-rubika-deeplink', "platform === 'rubika' && (\n                            <a style={{ display: 'inline-flex', alignItems: 'center', borderRadius: 9, padding: '7px 13px', background: 'var(--surface)', border: '1px solid var(--border)', color: 'var(--text)', fontSize: 13, fontWeight: 600, textDecoration: 'none' }} href={`https://rubika.ir/");

// 15) WooCommerce.tsx — کارت دانلود افزونه
insertAfterImports(WOO,
  "import PluginDownloadCard from '../../components/PluginDownloadCard';",
  'fe:woo-imports', "PluginDownloadCard from '../../components/PluginDownloadCard'");
insertAfter(WOO,
  '>+ اتصال سایت</Button></div>',
  '\n  <PluginDownloadCard />',
  'fe:woo-plugin-card-mount', '<PluginDownloadCard />');

// 16) Layout.tsx — تور onboarding در داشبورد کاربر
insertAfterImports(LAY,
  "import OnboardingTour from '../components/OnboardingTour';",
  'fe:lay-imports', "OnboardingTour from '../components/OnboardingTour'");
insertAfter(LAY,
  '    <div className={`dash-root${sidebarCollapsed ? \' is-sidebar-collapsed\' : \'\'}`}>\n',
  '\n      <OnboardingTour />\n',
  'fe:lay-tour-mount', '<OnboardingTour />');

// 17) shared.tsx — لینک «ربات‌های رسمی» در منوی ادمین
insertAfter(SHR,
  "      { to: '/dashboard/admin/settings/security', icon: 'admin', label: 'امنیت', short: 'امنیت' },\n",
  "      { to: '/dashboard/admin/settings/official-bots', icon: 'bots', label: 'ربات‌های رسمی', short: 'ربات رسمی' },\n",
  'fe:shr-sidebar-link', "'/dashboard/admin/settings/official-bots'");

// ============================ finalize ============================
if (FILESOUT) fs.writeFileSync(FILESOUT, FILES.join('\n') + '\n');
if (OPSOUT) fs.writeFileSync(OPSOUT, OPSLOG.join('\n') + '\n');
say('--- faz7: پایان — APPLIED=' + APPLIED + ' SKIP=' + SKIPPED + ' MISS=' + MISS);
if (MISS > 0) process.exit(2);
process.exit(0);
