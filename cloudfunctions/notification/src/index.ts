type Message = { id: string; userId: string; type: string; title: string; status: 'unread' };

export function createNotificationService(options: { sendSubscription: (message: Message) => Promise<void> }) {
  let nextId = 1;
  return {
    async notify(input: Omit<Message, 'id' | 'status'>) {
      const message: Message = { id: `message-${nextId++}`, ...input, status: 'unread' };
      try { await options.sendSubscription(message); return { message, subscriptionSent: true }; }
      catch { return { message, subscriptionSent: false }; }
    },
  };
}
