  if (platform === 'rubika') {
    // Rubika updates have their own flat shape (chat_id/type/text, optional
    // data wrapper). Normalize to the internal private/channel shapes so the
    // same BIND/DISCOVERY state machine runs for rubika.
    const rubikaUpdate = extractRubikaUpdate(body);
    if (!rubikaUpdate) return false;
    const isChannel = rubikaUpdate.type !== null && /channel/i.test(rubikaUpdate.type);
    if (isChannel) {
      return handleChannelPost(platform, { chatId: rubikaUpdate.chatId, title: null, username: null, type: rubikaUpdate.type, text: rubikaUpdate.text });
    }
    return handlePrivateMessage(platform, {
      chatId: rubikaUpdate.chatId,
      userId: rubikaUpdate.chatId, // private chat id doubles as the platform user id on rubika
      text: rubikaUpdate.text,
      forwardFromChat: rubikaUpdate.forwardFromChat,
    });
  }
