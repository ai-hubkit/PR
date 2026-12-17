  if (platform === 'rubika') {
    const rubikaWebhookUrl = base + '/api/v1/webhooks/official-bots/rubika';
    const rubikaApi = 'https://botapi.rubika.ir/v3/' + encodeURIComponent(creds.token) + '/updateBotEndpoints';
    const rubikaRes = await fetch(rubikaApi, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url: rubikaWebhookUrl, type: 'ReceiveUpdate' }),
    });
    const rubikaRaw = await rubikaRes.text();
    let rubikaPayload: { status?: string; message?: string } | null = null;
    try { rubikaPayload = JSON.parse(rubikaRaw) as { status?: string; message?: string }; } catch { rubikaPayload = null; }
    const rubikaStatus = rubikaPayload?.status ? String(rubikaPayload.status).toUpperCase() : null;
    if (!rubikaRes.ok || (rubikaStatus !== null && rubikaStatus !== 'OK')) {
      const detail = rubikaStatus ? 'status ' + rubikaStatus : 'HTTP ' + String(rubikaRes.status);
      if (rubikaPayload?.message) throw new Error('ثبت وب‌هوک ناموفق بود: ' + String(rubikaPayload.message).slice(0, 200));
      throw new Error('ثبت وب‌هوک ناموفق بود: ' + detail);
    }
    return { platform, ok: true, detail: 'وب‌هوک ثبت شد: ' + rubikaWebhookUrl };
  }
