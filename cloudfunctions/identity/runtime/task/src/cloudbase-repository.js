"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createCloudBaseTaskRepository = createCloudBaseTaskRepository;
const PAGE_SIZE = 100;
const WRITE_BATCH_SIZE = 20;
function documentId(...parts) {
    return parts.map((part) => encodeURIComponent(part)).join('__');
}
async function listRecords(collection, filters) {
    const records = [];
    for (let offset = 0;; offset += PAGE_SIZE) {
        const page = await collection.where(filters).skip(offset).limit(PAGE_SIZE).get();
        records.push(...page.data);
        if (page.data.length < PAGE_SIZE)
            return records;
    }
}
async function firstRecord(collection, filters) {
    const result = await collection.where(filters).limit(1).get();
    return result.data[0];
}
async function writeInBatches(items, write) {
    for (let offset = 0; offset < items.length; offset += WRITE_BATCH_SIZE) {
        await Promise.all(items.slice(offset, offset + WRITE_BATCH_SIZE).map(write));
    }
}
function stringArray(value) {
    return Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
}
function taskFrom(record) {
    return {
        id: String(record.id),
        organizationId: String(record.organizationId),
        managerId: String(record.managerId),
        ...(typeof record.name === 'string' ? { name: record.name } : {}),
        ...(typeof record.description === 'string' ? { description: record.description } : {}),
        ...(typeof record.guidance === 'string' ? { guidance: record.guidance } : {}),
        ...(typeof record.fileTypes === 'string' ? { fileTypes: record.fileTypes } : {}),
        ...(typeof record.maxFileSizeMb === 'number' ? { maxFileSizeMb: record.maxFileSizeMb } : {}),
        dueAt: String(record.dueAt),
        ...(typeof record.createdAt === 'string' ? { createdAt: record.createdAt } : {}),
        ...(typeof record.lateDueAt === 'string' ? { lateDueAt: record.lateDueAt } : {}),
        allowLate: record.allowLate === true,
        ...(typeof record.onTimeCoefficient === 'number' ? { onTimeCoefficient: record.onTimeCoefficient } : {}),
        ...(typeof record.lateCoefficient === 'number' ? { lateCoefficient: record.lateCoefficient } : {}),
        targetGroups: stringArray(record.targetGroups),
        ...(record.groupParticipantIds && typeof record.groupParticipantIds === 'object' && !Array.isArray(record.groupParticipantIds) ? { groupParticipantIds: Object.fromEntries(Object.entries(record.groupParticipantIds).map(([name, ids]) => [name, stringArray(ids)])) } : {}),
        attachmentFileIds: stringArray(record.attachmentFileIds),
        attachmentFileNames: stringArray(record.attachmentFileNames),
        participantIds: stringArray(record.participantIds),
    };
}
function submissionFrom(record) {
    return {
        id: String(record.id),
        taskId: String(record.taskId),
        organizationId: String(record.organizationId),
        managerId: String(record.managerId),
        memberProfileId: String(record.memberProfileId),
        content: String(record.content ?? ''),
        ...(typeof record.link === 'string' ? { link: record.link } : {}),
        fileIds: stringArray(record.fileIds),
        version: Number(record.version),
        late: record.late === true,
        submittedAt: String(record.submittedAt),
        status: record.status,
        ...(typeof record.score === 'number' ? { score: record.score } : {}),
        ...(typeof record.rawScore === 'number' ? { rawScore: record.rawScore } : {}),
        ...(typeof record.scoreCoefficient === 'number' ? { scoreCoefficient: record.scoreCoefficient } : {}),
        ...(typeof record.memberVisibleFeedback === 'string' ? { memberVisibleFeedback: record.memberVisibleFeedback } : {}),
        ...(typeof record.reviewerUserId === 'string' ? { reviewerUserId: record.reviewerUserId } : {}),
        ...(typeof record.reviewedAt === 'string' ? { reviewedAt: record.reviewedAt } : {}),
    };
}
function createCloudBaseTaskRepository({ database, now = () => new Date(), }) {
    const repository = {
        async saveTask(task) {
            const tasks = database.collection('tasks');
            const participants = database.collection('taskParticipants');
            const previousRecord = await firstRecord(tasks, { _id: documentId(task.id) });
            if (previousRecord && (previousRecord.organizationId !== task.organizationId || previousRecord.managerId !== task.managerId)) {
                throw new Error('A persisted task cannot change its administrator workspace.');
            }
            const previousIds = new Set(previousRecord?.publicationStatus === 'publishing' ? [] : stringArray(previousRecord?.participantIds));
            const nextIds = new Set(task.participantIds);
            const timestamp = now().toISOString();
            const taskRecord = {
                ...task,
                participantIds: [...task.participantIds],
                createdAt: typeof previousRecord?.createdAt === 'string' ? previousRecord.createdAt : timestamp,
                updatedAt: timestamp,
                createdBy: task.managerId,
            };
            const isNew = !previousRecord || previousRecord.publicationStatus === 'publishing';
            if (isNew)
                await tasks.doc(documentId(task.id)).set({ data: { ...taskRecord, publicationStatus: 'publishing' } });
            await writeInBatches(task.participantIds.filter((id) => !previousIds.has(id)), (memberProfileId) => participants.doc(documentId(task.id, memberProfileId)).set({ data: {
                    id: `${task.id}:${memberProfileId}`,
                    taskId: task.id,
                    organizationId: task.organizationId,
                    managerId: task.managerId,
                    memberProfileId,
                    status: 'active',
                    submissionVersion: 0,
                    createdAt: timestamp,
                    updatedAt: timestamp,
                    createdBy: task.managerId,
                } }));
            await tasks.doc(documentId(task.id)).set({ data: { ...taskRecord, publicationStatus: 'active' } });
            const existingAssignments = await listRecords(participants, { taskId: task.id });
            await writeInBatches(existingAssignments.filter((record) => !nextIds.has(String(record.memberProfileId))), (record) => participants.doc(documentId(task.id, String(record.memberProfileId))).remove());
            return taskFrom({ ...task, createdAt: taskRecord.createdAt });
        },
        async getTask(taskId) {
            const record = await firstRecord(database.collection('tasks'), { _id: documentId(taskId) });
            return record && record.publicationStatus !== 'publishing' ? taskFrom(record) : undefined;
        },
        async listTasksForMember(memberProfileId) {
            const participantRecords = await listRecords(database.collection('taskParticipants'), { memberProfileId, status: 'active' });
            const taskRecords = await Promise.all(participantRecords.map((record) => firstRecord(database.collection('tasks'), { _id: documentId(String(record.taskId)) })));
            return taskRecords.filter((record) => Boolean(record) && record?.publicationStatus !== 'publishing' && stringArray(record?.participantIds).includes(memberProfileId)).map(taskFrom)
                .sort((left, right) => String(right.createdAt ?? right.dueAt).localeCompare(String(left.createdAt ?? left.dueAt)));
        },
        async listTasksForManager(scope) {
            return (await listRecords(database.collection('tasks'), scope)).filter((record) => record.publicationStatus !== 'publishing')
                .map(taskFrom)
                .sort((left, right) => String(right.createdAt ?? right.dueAt).localeCompare(String(left.createdAt ?? left.dueAt)));
        },
        async updateTask(input) {
            const current = await firstRecord(database.collection('tasks'), { _id: documentId(input.taskId) });
            if (!current || current.organizationId !== input.organizationId || current.managerId !== input.managerId)
                return undefined;
            const task = taskFrom(current);
            return repository.saveTask({
                ...task,
                ...input.changes,
                id: task.id,
                organizationId: task.organizationId,
                managerId: task.managerId,
                participantIds: [...(input.changes.participantIds ?? task.participantIds)],
                targetGroups: [...(input.changes.targetGroups ?? task.targetGroups ?? [])],
                groupParticipantIds: input.changes.groupParticipantIds ?? task.groupParticipantIds,
                attachmentFileIds: [...(input.changes.attachmentFileIds ?? task.attachmentFileIds ?? [])],
                attachmentFileNames: [...(input.changes.attachmentFileNames ?? task.attachmentFileNames ?? [])],
            });
        },
        async deleteTask(input) {
            const tasks = database.collection('tasks');
            const current = await firstRecord(tasks, { _id: documentId(input.taskId) });
            if (!current || current.organizationId !== input.organizationId || current.managerId !== input.managerId)
                return false;
            const participants = database.collection('taskParticipants');
            await tasks.doc(documentId(input.taskId)).remove();
            const participantRecords = await listRecords(participants, { taskId: input.taskId });
            await writeInBatches(participantRecords, (record) => participants.doc(documentId(input.taskId, String(record.memberProfileId))).remove());
            return true;
        },
        async createSubmissionVersion(input) {
            return database.runTransaction(async (transaction) => {
                const taskRecord = await firstRecord(transaction.collection('tasks'), { _id: documentId(input.taskId) });
                if (!taskRecord || taskRecord.publicationStatus === 'publishing' || !stringArray(taskRecord.participantIds).includes(input.memberProfileId))
                    throw new Error('Task not found.');
                const participantId = documentId(input.taskId, input.memberProfileId);
                const participantRecord = await firstRecord(transaction.collection('taskParticipants'), { _id: participantId });
                if (!participantRecord || participantRecord.status !== 'active')
                    throw new Error('Member is not in the task participant snapshot.');
                const version = Number(participantRecord.submissionVersion ?? 0) + 1;
                const submissionId = `submission-${input.taskId}-${input.memberProfileId}-${version}`;
                await transaction.collection('taskParticipants').doc(participantId).update({
                    data: { submissionVersion: version, updatedAt: input.submittedAt },
                });
                const record = {
                    id: submissionId,
                    taskId: input.taskId,
                    organizationId: taskRecord.organizationId,
                    managerId: taskRecord.managerId,
                    memberProfileId: input.memberProfileId,
                    content: input.content,
                    ...(input.link ? { link: input.link } : {}),
                    fileIds: [...input.fileIds],
                    version,
                    late: input.late,
                    submittedAt: input.submittedAt,
                    status: input.status,
                    createdAt: input.submittedAt,
                    updatedAt: input.submittedAt,
                    createdBy: input.memberProfileId,
                };
                await transaction.collection('taskSubmissions').doc(documentId(submissionId)).set({ data: record });
                return submissionFrom(record);
            });
        },
        async getSubmission(submissionId) {
            const record = await firstRecord(database.collection('taskSubmissions'), { _id: documentId(submissionId) });
            return record ? submissionFrom(record) : undefined;
        },
        async listSubmissionsForMember(memberProfileId) {
            return (await listRecords(database.collection('taskSubmissions'), { memberProfileId }))
                .map(submissionFrom)
                .sort((left, right) => left.submittedAt.localeCompare(right.submittedAt) || left.version - right.version);
        },
        async listSubmissionsForManager(scope) {
            return (await listRecords(database.collection('taskSubmissions'), scope))
                .map(submissionFrom)
                .sort((left, right) => left.submittedAt.localeCompare(right.submittedAt) || left.id.localeCompare(right.id));
        },
        async updateSubmission(input) {
            return database.runTransaction(async (transaction) => {
                const submissions = transaction.collection('taskSubmissions');
                const current = await firstRecord(submissions, { _id: documentId(input.submissionId) });
                if (!current || current.organizationId !== input.organizationId || current.managerId !== input.managerId)
                    return undefined;
                const changes = {
                    status: input.status,
                    score: input.score ?? null,
                    rawScore: input.rawScore ?? null,
                    scoreCoefficient: input.scoreCoefficient ?? null,
                    memberVisibleFeedback: input.memberVisibleFeedback,
                    reviewerUserId: input.reviewerUserId,
                    reviewedAt: input.reviewedAt,
                    updatedAt: input.reviewedAt,
                };
                await submissions.doc(documentId(input.submissionId)).update({ data: changes });
                return submissionFrom({ ...current, ...changes });
            });
        },
    };
    return repository;
}
