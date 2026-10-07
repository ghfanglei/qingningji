"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createTaskManagerCommandHandler = createTaskManagerCommandHandler;
const authorize_ts_1 = require("../../_shared/src/authorize.js");
function requiredString(input, name) {
    if (typeof input[name] !== 'string' || !input[name])
        throw new Error(`${name} is required.`);
    return input[name];
}
function scoreFrom(input) {
    if (typeof input.score !== 'number')
        throw new Error('score is required.');
    return input.score;
}
function createTaskManagerCommandHandler(options) {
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
        handle(request) {
            authorizeManager(request.context);
            const scope = { organizationId: request.context.organizationId, managerId: request.context.userId };
            switch (request.command) {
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
