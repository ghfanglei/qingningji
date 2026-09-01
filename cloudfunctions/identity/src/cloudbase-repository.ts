import type { IdentityRepository, IdentityScope, StoredChangeLog, StoredChangeRequest, StoredMember } from './repository.ts';

type Db = { collection(name: string): any; runTransaction?<T>(fn: (tx: Db) => Promise<T>): Promise<T> };

const id = (value: string) => encodeURIComponent(value);
const member = (r: any): StoredMember => ({ id: String(r.id ?? r._id), organizationId: String(r.organizationId), managerId: String(r.managerId), name: String(r.name), memberNo: String(r.memberNo), groups: Array.isArray(r.groups) ? r.groups.filter((v: any): v is string => typeof v === 'string') : [], ...(typeof r.userId === 'string' ? { userId: r.userId } : {}) });
const request = (r: any): StoredChangeRequest => ({ ...r, id: String(r.id ?? r._id), before: { ...r.before }, changes: { ...r.changes } });
const log = (r: any): StoredChangeLog => ({ ...r, id: String(r.id ?? r._id), before: { ...r.before }, after: { ...r.after } });
async function list(db: Db, name: string, where: any) { return (await db.collection(name).where(where).limit(1000).get()).data ?? []; }

export function createCloudBaseIdentityRepository({ database }: { database: Db }): IdentityRepository {
  return {
    async insertMembers(items) { await Promise.all(items.map((m) => database.collection('memberProfiles').doc(id(m.id)).set({ data: { ...m, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), createdBy: m.managerId } }))); return items; },
    async listMembers(scope: IdentityScope) { return (await list(database, 'memberProfiles', scope)).map(member); },
    async claimMember(input) { const current = await database.collection('memberProfiles').doc(id(input.memberId)).get(); const r = current.data; if (!r || r.organizationId !== input.organizationId || r.managerId !== input.managerId || r.userId) return undefined; await database.collection('memberProfiles').doc(id(input.memberId)).update({ data: { userId: input.userId, updatedAt: new Date().toISOString() } }); return member({ ...r, userId: input.userId }); },
    async saveChangeRequest(value) { await database.collection('memberChangeRequests').doc(id(value.id)).set({ data: value }); return value; },
    async listChangeRequests(scope) { return (await list(database, 'memberChangeRequests', scope)).map(request); },
    async saveChangeLog(value) { await database.collection('memberChangeLogs').doc(id(value.id)).set({ data: value }); return value; },
    async listChangeLogs(scope) { return (await list(database, 'memberChangeLogs', scope)).map(log); },
    async reviewMemberChangeRequest(input) { const ref = database.collection('memberChangeRequests').doc(id(input.requestId)); const current = await ref.get(); const r = current.data; if (!r || r.organizationId !== input.organizationId || r.managerId !== input.managerId) return { kind: 'not_found' }; if (r.status !== 'pending') return { kind: 'already_reviewed' }; const reviewed = { ...r, status: input.decision, reviewerId: input.reviewerId, reviewedAt: input.operatedAt }; await ref.update({ data: reviewed }); const mref = database.collection('memberProfiles').doc(id(r.memberProfileId)); const mr = (await mref.get()).data; if (mr && input.decision === 'approved') { const changes = r.type === 'profile' ? r.changes : {}; await mref.update({ data: { ...(changes.name ? { name: changes.name } : {}), ...(changes.memberNo ? { memberNo: changes.memberNo } : {}), ...(r.type === 'unbind' ? { userId: null } : {}), updatedAt: input.operatedAt } }); } const before = r.before; const after = mr ? { name: changesName(r, mr), memberNo: changesNo(r, mr) } : before; const entry: StoredChangeLog = { id: input.logId, organizationId: input.organizationId, managerId: input.managerId, memberProfileId: r.memberProfileId, requestId: r.id, type: r.type, action: input.decision, before, after, operatorId: input.reviewerId, operatedAt: input.operatedAt }; await database.collection('memberChangeLogs').doc(id(entry.id)).set({ data: entry }); return { kind: 'reviewed', request: request(reviewed), log: entry }; },
  };
}
function changesName(r: any, m: any) { return r.status === 'approved' && r.type === 'profile' && r.changes?.name ? r.changes.name : m.name; }
function changesNo(r: any, m: any) { return r.status === 'approved' && r.type === 'profile' && r.changes?.memberNo ? r.changes.memberNo : m.memberNo; }
