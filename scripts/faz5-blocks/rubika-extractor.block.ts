export function extractRubikaUpdate(body: unknown): {
  chatId: string;
  text: string;
  type: string | null;
  updateId: string | null;
  forwardFromChat: { id: string; title: string | null; username: string | null } | null;
} | null {
  // Rubika Bot API webhook updates are flat ({ chat_id, type, text, ... }) and
  // some deliveries wrap the payload in `data`. Normalize tolerantly — never
  // throw for unknown shapes (the receiver must ack instead of retry-looping).
  if (!body || typeof body !== 'object') return null;
  const obj = body as Record<string, unknown>;
  const inner = (obj.data && typeof obj.data === 'object' ? obj.data : obj) as Record<string, unknown>;
  const chatId = typeof inner.chat_id === 'string' || typeof inner.chat_id === 'number' ? String(inner.chat_id) : null;
  if (!chatId || chatId.trim() === '') return null;
  const text = typeof inner.text === 'string' ? inner.text : '';
  const type = typeof inner.type === 'string' ? inner.type : null;
  const updateId = typeof inner.update_id === 'string' || typeof inner.update_id === 'number' ? String(inner.update_id) : null;
  const forwardRaw = (inner.forwarded_from ?? inner.forward_from ?? null) as unknown;
  let forwardFromChat: { id: string; title: string | null; username: string | null } | null = null;
  const fObj = (forwardRaw && typeof forwardRaw === 'object' ? forwardRaw : null) as Record<string, unknown> | null;
  const fIdFromObj = fObj
    ? typeof fObj.chat_id === 'string' || typeof fObj.chat_id === 'number'
      ? String(fObj.chat_id)
      : typeof fObj.id === 'string' || typeof fObj.id === 'number'
        ? String(fObj.id)
        : null
    : null;
  const fId = fIdFromObj ?? (typeof forwardRaw === 'string' && forwardRaw.trim() !== '' ? forwardRaw.trim() : null);
  if (fId) {
    forwardFromChat = {
      id: fId,
      title: fObj && typeof fObj.title === 'string' ? fObj.title : null,
      username: fObj && typeof fObj.username === 'string' ? fObj.username : null,
    };
  }
  return { chatId: chatId.trim(), text, type, updateId, forwardFromChat };
}
