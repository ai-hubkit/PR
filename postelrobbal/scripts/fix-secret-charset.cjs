'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const P_ADMIN = path.join(os.homedir(), 'postelrobbal/app/src/modules/admin/admin.routes.ts');
const admin = fs.readFileSync(P_ADMIN, 'utf8');
const re = /webhookSecret:\s*z\.string\(\)[^,\n]*/g;
const matches = admin.match(re) || [];
if (matches.length !== 1) {
  console.log('PROBLEM: webhookSecret zod line count=' + matches.length + ' (expected 1)');
  admin.split('\n').forEach(function (l, i) { if (l.indexOf('webhookSecret') !== -1) console.log((i + 1) + ': ' + l.trim().slice(0, 200)); });
  console.log('NOTHING WRITTEN');
  process.exit(1);
}
const NEW = "webhookSecret: z.string().trim().min(16).max(128).regex(/^[A-Za-z0-9_-]+$/, 'کلید وب‌هوک فقط می‌تواند شامل حروف انگلیسی، رقم، خط تیره (-) و زیرخط (_) باشد و باید ۱۶ تا ۱۲۸ کاراکتر باشد').optional()";
const next = admin.replace(re, NEW);
fs.writeFileSync(P_ADMIN + '.bak-secret', admin);
fs.writeFileSync(P_ADMIN, next);
console.log('DONE-SECRET (admin.routes.ts patched, backup .bak-secret)');
