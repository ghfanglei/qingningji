"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createPersistentTaskManagerCommandHandler = createPersistentTaskManagerCommandHandler;
const authorize_ts_1 = require("../../_shared/src/authorize.js");
function requiredString(input, name) {
    const value = input[name];
    if (typeof value !== 'string' || !value)
        throw new Error(`${name} is required.`);
    return value;
}
function scoreFrom(input) {
    if (typeof input.score !== 'number')
        throw new Error('score is required.');
    return input.score;
}
function requiredBoolean(input, name) {
    const value = input[name];
    if (typeof value !== 'boolean')
        throw new Error(`${name} is required.`);
    return value;
}
function requiredStringArray(input, name) {
    const value = input[name];
    if (!Array.isArray(value) || value.some((item) => typeof item !== 'string'))
        throw new Error(`${name} is required.`);
    return [...value];
}
function taskFrom(input, scope) {
    return {
        id: requiredString(input, 'id'),
        ...scope,
        name: requiredString(input, 'name'),
        ...(typeof input.description === 'string' ? { description: input.description } : {}),
        ...(typeof input.fileTypes === 'string' ? { fileTypes: input.fileTypes } : {}),
        ...(typeof input.maxFileSizeMb === 'number' ? { maxFileSizeMb: input.maxFileSizeMb } : {}),
        dueAt: requiredString(input, 'dueAt'),
        allowLate: requiredBoolean(input, 'allowLate'),
        participantIds: requiredStringArray(input, 'participantIds'),
    };
}
function changesFrom(input) {
    const changes = {};
    if ('name' in input)
        changes.name = requiredString(input, 'name');
    if ('description' in input && typeof input.description === 'string')
        changes.description = input.description;
    if ('fileTypes' in input && typeof input.fileTypes === 'string')
        changes.fileTypes = input.fileTypes;
    if ('maxFileSizeMb' in input && typeof input.maxFileSizeMb === 'number')
        changes.maxFileSizeMb = input.maxFileSizeMb;
    if ('dueAt' in input)
        changes.dueAt = requiredString(input, 'dueAt');
    if ('allowLate' in input)
        changes.allowLate = requiredBoolean(input, 'allowLate');
    if ('participantIds' in input)
        changes.participantIds = requiredStringArray(input, 'participantIds');
    return changes;
}
function createPersistentTaskManagerCommandHandler(options) {
    function authorizeManager(context) {
        (0, authorize_ts_1.authorize)({
            userId: context.userId,
            organizationId: context.organizationId,
            on: options.now().toISOString().slice(0, 10),
            requiredPermission: 'task.manage',
            grants: context.grants,
        });
    }
    return {
        async handle(request) {
            authorizeManager(request.context);
            const scope = { organizationId: request.context.organizationId, managerId: request.context.userId };
            switch (request.command) {
                case 'task.list':
                    return options.service.listTasksForManager(scope);
                case 'task.create':
                    return options.service.createForManager(taskFrom(request.input, scope));
                case 'task.update':
                    return options.service.updateForManager({ ...scope, taskId: requiredString(request.input, 'taskId'), changes: changesFrom(request.input) });
                case 'task.delete':
                    return options.service.deleteForManager({ ...scope, taskId: requiredString(request.input, 'taskId') });
                case 'task.submissions':
                    return options.service.listForManager(scope);
                case 'task.review':
                    return options.service.reviewForManager({
                        ...scope,
                        submissionId: requiredString(request.input, 'submissionId'),
                        score: scoreFrom(request.input),
                        memberVisibleFeedback: requiredString(request.input, 'memberVisibleFeedback'),
                        reviewerUserId: request.context.userId,
                    });
                case 'task.return':
                    return options.service.returnForReworkForManager({
                        ...scope,
                        submissionId: requiredString(request.input, 'submissionId'),
                        memberVisibleFeedback: requiredString(request.input, 'memberVisibleFeedback'),
                        reviewerUserId: request.context.userId,
                    });
                default:
                    throw new Error('Task manager command is not supported.');
            }
        },
    };
}
