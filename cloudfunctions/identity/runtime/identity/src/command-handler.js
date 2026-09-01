"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createIdentityCommandHandler = createIdentityCommandHandler;
const authorize_ts_1 = require("../../_shared/src/authorize.js");
function organizationIdFrom(input) {
    if (typeof input.organizationId !== 'string' || !input.organizationId)
        throw new Error('Organization is required.');
    return input.organizationId;
}
function createIdentityCommandHandler(options) {
    function authorizeMemberManager(context, organizationId) {
        (0, authorize_ts_1.authorize)({
            userId: context.userId,
            organizationId,
            on: options.now().toISOString().slice(0, 10),
            requiredPermission: 'member.manage',
            grants: context.grants,
        });
    }
    return {
        handle(request) {
            const organizationId = organizationIdFrom(request.input);
            authorizeMemberManager(request.context, organizationId);
            const scope = { organizationId, managerId: request.context.userId };
            switch (request.command) {
                case 'identity.members':
                    return options.service.listManagedMembers(scope);
                case 'identity.groups':
                    return options.service.listManagedGroups(scope);
                case 'identity.member-change-requests':
                    return options.service.listMemberChangeRequests(scope);
                case 'identity.member-change-logs':
                    return options.service.listMemberChangeLogs(scope);
                case 'identity.review-member-change-request': {
                    if (typeof request.input.requestId !== 'string')
                        throw new Error('Change request is required.');
                    if (request.input.decision !== 'approved' && request.input.decision !== 'rejected')
                        throw new Error('A valid review decision is required.');
                    return options.service.reviewMemberChangeRequest({
                        ...scope,
                        requestId: request.input.requestId,
                        reviewerId: request.context.userId,
                        decision: request.input.decision,
                    });
                }
                default:
                    throw new Error('Identity command is not supported.');
            }
        },
    };
}
