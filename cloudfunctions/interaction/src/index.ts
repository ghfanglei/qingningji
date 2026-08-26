type Record = { id: string; activityId: string; memberProfileId: string; level: 'excellent' | 'good' | 'basic' | 'needs_improvement'; recorderUserId: string; status: 'pending_confirmation' | 'confirmed'; createdAt: string };

export function createInteractionService(options: { now: () => string }) {
  const records = new Map<string, Record>();
  let nextId = 1;
  return {
    recordByAssistant(input: Omit<Record, 'id' | 'status' | 'createdAt'>) {
      const record: Record = { id: `interaction-${nextId++}`, ...input, status: 'pending_confirmation', createdAt: options.now() };
      records.set(record.id, record);
      return record;
    },
    confirm(input: { recordId: string; administratorUserId: string }) {
      const record = records.get(input.recordId);
      if (!record || record.status !== 'pending_confirmation') throw new Error('Interaction record cannot be confirmed.');
      record.status = 'confirmed';
      return { ...record, confirmedBy: input.administratorUserId };
    },
  };
}
