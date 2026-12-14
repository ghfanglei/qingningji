import { describe, expect, it } from 'vitest';
import type { DbLike } from '../writeAuditLog';
import { writeAuditLog } from '../writeAuditLog';

function createMemoryDb(): { db: DbLike; rows: Map<string, Record<string, unknown>> } {
  const rows = new Map<string, Record<string, unknown>>();
  const db: DbLike = {
    collection(name: string) {
      expect(name).toBe('auditLogs');
      return {
        async add({ data }) {
          const id = String(data.id ?? `gen_${rows.size + 1}`);
          rows.set(id, data);
          return { id };
        },
        doc(id: string) {
          return {
            async set({ data }) {
              rows.set(id, data);
            },
            async get() {
              return { data: rows.get(id) };
            },
            async update({ data }) {
              const prev = rows.get(id) ?? {};
              rows.set(id, { ...prev, ...data });
            },
          };
        },
      };
    },
  };
  return { db, rows };
}

describe('writeAuditLog', () => {
  it('写入包含操作人、动作、作用域、前后值快照与原因的审计日志', async () => {
    const { db, rows } = createMemoryDb();
    const record = await writeAuditLog(db, {
      actorId: 'admin-1',
      action: 'user.unbind',
      scopeType: 'platform',
      scopeId: 'platform',
      targetId: 'student-1',
      before: { unionId: 'u1', studentNo: '2025001' },
      after: { unionId: null, studentNo: '2025001' },
      reason: '误认领解绑',
      createdAt: 1_700_000_000_000,
    });

    expect(record.actorId).toBe('admin-1');
    expect(record.action).toBe('user.unbind');
    expect(record.before).toEqual({ unionId: 'u1', studentNo: '2025001' });
    expect(record.after).toEqual({ unionId: null, studentNo: '2025001' });
    expect(record.reason).toBe('误认领解绑');
    expect(rows.get(record.id)).toEqual(record);
  });
});
