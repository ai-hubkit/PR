  app.post('/admin/settings/official-bots' + '/rubika-register', settingsManage, async (req, reply) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as { token?: string };
    const token = String(body.token || '').trim();
    if (!token || !/^[A-Za-z0-9_-]{20,256}$/.test(token)) {
      return reply.code(400).send({ success: false, message: 'توکن روبیکا را وارد کنید', error: { code: 'INVALID_TOKEN', message: 'توکن روبیکا را وارد کنید (فقط حروف لاتین، رقم، خط تیره و زیرخط).' } });
    }
    const webhookUrl = 'https://postyarhub.ir/api/v1/webhooks/official-bots/rubika';
    try {
      const getMeRes = await fetch('https://botapi.rubika.ir/v3/' + encodeURIComponent(token) + '/getMe', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
      const getMeRaw = await getMeRes.text();
      if (!getMeRes.ok) {
        return reply.code(400).send({ success: false, message: 'توکن روبیکا رد شد', error: { code: 'RUBIKA_GETME_FAILED', message: 'توکن روبیکا رد شد (getMe): ' + getMeRaw.slice(0, 200) } });
      }
      const res = await fetch('https://botapi.rubika.ir/v3/' + encodeURIComponent(token) + '/updateBotEndpoints', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: webhookUrl, type: 'ReceiveUpdate' }) });
      const raw = await res.text();
      let payload: { status?: string } | null = null;
      try { payload = JSON.parse(raw) as { status?: string }; } catch (e) { payload = null; }
      if (payload && payload.status && String(payload.status).toUpperCase() !== 'OK') {
        return reply.code(400).send({ success: false, message: 'ثبت وب‌هوک روبیکا ناموفق بود', error: { code: 'RUBIKA_REGISTER_FAILED', message: 'پاسخ روبیکا: ' + raw.slice(0, 300) } });
      }
      if (!res.ok) {
        return reply.code(400).send({ success: false, message: 'ثبت وب‌هوک روبیکا ناموفق بود', error: { code: 'RUBIKA_HTTP_FAILED', message: 'HTTP ' + String(res.status) + ': ' + raw.slice(0, 300) } });
      }
      return reply.send({ success: true, data: { ok: true, platform: 'rubika', url: webhookUrl, detail: raw.slice(0, 300) } });
    } catch (err) {
      return reply.code(502).send({ success: false, message: 'خطای ارتباط با سرور روبیکا', error: { code: 'RUBIKA_UNREACHABLE', message: 'خطای ارتباط با سرور روبیکا: ' + String((err as Error).message || err) } });
    }
  });
