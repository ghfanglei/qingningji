"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createCloudBaseIdentityRepository = createCloudBaseIdentityRepository;
const id = (value) => encodeURIComponent(value);
const member = (r) => ({ id: String(r.id ?? r._id), organizationId: String(r.organizationId), managerId: String(r.managerId), name: String(r.name), memberNo: String(r.memberNo), personType: r.personType === 'student' || r.personType === 'employee' ? r.personType : 'unspecified', status: r.status === 'archived' ? 'archived' : 'active', groups: Array.isArray(r.groups) ? r.groups.filter((v) => typeof v === 'string') : [], ...(typeof r.userId === 'string' ? { userId: r.userId } : {}), ...(typeof r.createdAt === 'string' ? { createdAt: r.createdAt } : {}) });
const request = (r) => ({ ...r, id: String(r.id ?? r._id), before: { ...r.before }, changes: { ...r.changes } });
const log = (r) => ({ ...r, id: String(r.id ?? r._id), before: { ...r.before }, after: { ...r.after } });
async function list(db, name, where) { return (await db.collection(name).where(where).limit(1000).get()).data ?? []; }
function createCloudBaseIdentityRepository({ database }) {
    return {
        async insertMembers(items) {
            const prepared = [];
            for (const item of items) {
                const peers = await list(database, 'memberProfiles', { organizationId: item.organizationId, memberNo: item.memberNo });
                if (peers.some((peer) => peer.name !== item.name))
                    throw new Error(`编号 ${item.memberNo} 在当前组织已属于其他姓名，请先核对。`);
                const linkedIds = [...new Set(peers.map((peer) => peer.userId).filter((value) => typeof value === 'string' && Boolean(value)))];
                if (linkedIds.length > 1)
                    throw new Error(`编号 ${item.memberNo} 存在不同微信身份，请先联系管理员处理。`);
                prepared.push(linkedIds[0] ? { ...item, userId: linkedIds[0] } : item);
            }
            for (let start = 0; start < prepared.length; start += 10) {
                const batch = prepared.slice(start, start + 10);
                const written = await Promise.allSettled(batch.map((m) => database.collection('memberProfiles').doc(id(m.id)).set({ data: { ...m, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), createdBy: m.managerId } })));
                if (written.some((result) => result.status === 'rejected'))
                    throw new Error('人员导入未完成，已写入的记录会保留；请重试同一文件补齐。');
            }
            return prepared;
        },
        async listMembers(scope) { return (await list(database, 'memberProfiles', scope)).filter((r) => r.status !== 'archived').map(member); },
        async listArchivedMembers(scope) { return (await list(database, 'memberProfiles', scope)).filter((r) => r.status === 'archived').map(member); },
        async updateMember(input) { const ref = database.collection('memberProfiles').doc(id(input.memberId)); const current = (await ref.get()).data; if (!current || current.organizationId !== input.organizationId || current.managerId !== input.managerId || current.status === 'archived')
            return undefined; const changes = { ...input.changes, updatedAt: new Date().toISOString() }; await ref.update({ data: changes }); return member({ ...current, ...changes }); },
        async archiveMember(input) { const ref = database.collection('memberProfiles').doc(id(input.memberId)); const current = (await ref.get()).data; if (!current || current.organizationId !== input.organizationId || current.managerId !== input.managerId || current.status === 'archived')
            return false; await ref.update({ data: { status: 'archived', updatedAt: new Date().toISOString() } }); return true; },
        async restoreMember(input) { const ref = database.collection('memberProfiles').doc(id(input.memberId)); const current = (await ref.get()).data; if (!current || current.organizationId !== input.organizationId || current.managerId !== input.managerId || current.status !== 'archived')
            return false; await ref.update({ data: { status: 'active', updatedAt: new Date().toISOString() } }); return true; },
        async unbindMember(input) { const ref = database.collection('memberProfiles').doc(id(input.memberId)); const current = (await ref.get()).data; if (!current || current.organizationId !== input.organizationId || current.managerId !== input.managerId || current.status === 'archived' || current.userId !== input.expectedUserId)
            return false; await ref.update({ data: { userId: null, updatedAt: new Date().toISOString() } }); return true; },
        async claimMember(input) { const current = await database.collection('memberProfiles').doc(id(input.memberId)).get(); const r = current.data; if (!r || r.organizationId !== input.organizationId || r.managerId !== input.managerId || r.status === 'archived' || (r.userId && r.userId !== input.userId))
            return undefined; if (!r.userId)
            await database.collection('memberProfiles').doc(id(input.memberId)).update({ data: { userId: input.userId, updatedAt: new Date().toISOString() } }); return member({ ...r, userId: input.userId }); },
        async saveChangeRequest(value) { await database.collection('memberChangeRequests').doc(id(value.id)).set({ data: value }); return value; },
        async listChangeRequests(scope) { return (await list(database, 'memberChangeRequests', scope)).map(request); },
        async saveChangeLog(value) { await database.collection('memberChangeLogs').doc(id(value.id)).set({ data: value }); return value; },
        async listChangeLogs(scope) { return (await list(database, 'memberChangeLogs', scope)).map(log); },
        async reviewMemberChangeRequest(input) { const ref = database.collection('memberChangeRequests').doc(id(input.requestId)); const current = await ref.get(); const r = current.data; if (!r || r.organizationId !== input.organizationId || r.managerId !== input.managerId)
            return { kind: 'not_found' }; if (r.status !== 'pending')
            return { kind: 'already_reviewed' }; const reviewed = { ...r, status: input.decision, reviewerId: input.reviewerId, reviewedAt: input.operatedAt }; await ref.update({ data: reviewed }); const mref = database.collection('memberProfiles').doc(id(r.memberProfileId)); const mr = (await mref.get()).data; if (mr && input.decision === 'approved') {
            const changes = r.type === 'profile' ? r.changes : {};
            await mref.update({ data: { ...(changes.name ? { name: changes.name } : {}), ...(changes.memberNo ? { memberNo: changes.memberNo } : {}), ...(r.type === 'unbind' ? { userId: null } : {}), updatedAt: input.operatedAt } });
        } const before = r.before; const after = mr ? { name: changesName(r, mr), memberNo: changesNo(r, mr) } : before; const entry = { id: input.logId, organizationId: input.organizationId, managerId: input.managerId, memberProfileId: r.memberProfileId, requestId: r.id, type: r.type, action: input.decision, before, after, operatorId: input.reviewerId, operatedAt: input.operatedAt }; await database.collection('memberChangeLogs').doc(id(entry.id)).set({ data: entry }); return { kind: 'reviewed', request: request(reviewed), log: entry }; },
    };
}
function changesName(r, m) { return r.status === 'approved' && r.type === 'profile' && r.changes?.name ? r.changes.name : m.name; }
function changesNo(r, m) { return r.status === 'approved' && r.type === 'profile' && r.changes?.memberNo ? r.changes.memberNo : m.memberNo; }
