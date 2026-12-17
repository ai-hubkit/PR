  app.post('/admin/settings/official-bots' + '/eita-test', settingsManage, async (req, reply) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as { token?: string; chat_id?: string; text?: string };
    const token = String(body.token || '').trim();
    const chatId = String(body.chat_id || '').trim();
    const text = String(body.text || '').trim() || 'پیام آزمایشی از پُست‌یار';
    if (!token) {
      return reply.code(400).send({ success: false, message: 'توکن ایتایار را وارد کنید', error: { code: 'INVALID_TOKEN', message: 'توکن ایتایار را وارد کنید.' } });
    }
    if (!/^[0-9]{4,20}$/.test(chatId)) {
      return reply.code(400).send({ success: false, message: 'chat_id نامعتبر است', error: { code: 'INVALID_CHAT_ID', message: 'chat_id باید عددی باشد (مطابق مستند ایتایار).' } });
    }
    try {
      const res = await fetch('https://eitaayar.ir/api/app/sendMessage', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: token, chat_id: Number(chatId), text: text }) });
      const raw = await res.text();
      let sendOk = res.ok;
      try {
        const j = JSON.parse(raw) as { ok?: boolean };
        if (j && j.ok === false) sendOk = false;
      } catch (e) { /* پاسخ غیر JSON: طبق مستند، موفقیت فقط ok:true است */ }
      if (!sendOk) {
        return reply.code(400).send({ success: false, message: 'ارسال آزمایشی ایتا ناموفق بود', error: { code: 'EITA_SEND_FAILED', message: 'پاسخ ایتایار: ' + raw.slice(0, 300) } });
      }
      return reply.send({ success: true, data: { ok: true, platform: 'eita', detail: raw.slice(0, 300) } });
    } catch (err) {
      return reply.code(502).send({ success: false, message: 'خطای ارتباط با ایتایار', error: { code: 'EITA_UNREACHABLE', message: 'خطای ارتباط با ایتایار: ' + String((err as Error).message || err) } });
    }
  });
