"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createParticipantValidator = createParticipantValidator;
function createParticipantValidator(database) {
    return async (scope, participantIds) => {
        if (!participantIds.length || new Set(participantIds).size !== participantIds.length)
            throw new Error('请选择有效的任务参与人员。');
        const allowed = new Set();
        for (let offset = 0;; offset += 100) {
            const page = await database.collection('memberProfiles').where(scope).skip(offset).limit(100).get();
            page.data.filter((member) => member.status !== 'archived').forEach((member) => allowed.add(String(member.id ?? member._id)));
            if (page.data.length < 100)
                break;
        }
        if (participantIds.some((id) => !allowed.has(id)))
            throw new Error('任务参与人员必须属于当前组织的有效名册。');
    };
}
