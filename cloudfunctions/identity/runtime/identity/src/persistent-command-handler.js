"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createPersistentIdentityCommandHandler = createPersistentIdentityCommandHandler;
const authorize_ts_1 = require("../../_shared/src/authorize.js");
function organizationIdFrom(input) {
    if (typeof input.organizationId !== 'string' || !input.organizationId)
        throw new Error('Organization is required.');
    return input.organizationId;
}
function createPersistentIdentityCommandHandler(options) {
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
        async handle(request) {
            const organizationId = organizationIdFrom(request.input);
            authorizeMemberManager(request.context, organizationId);
            const scope = { organizationId, managerId: request.context.userId };
            switch (request.command) {
                case 'identity.members':
                    return options.service.listMembers(scope);
                case 'identity.groups':
                    return options.service.listGroups(scope);
                case 'identity.member-change-requests':
                    return options.service.listMemberChangeRequests(scope);
                case 'identity.member-change-logs':
                    return options.service.listMemberChangeLogs(scope);
                case 'identity.import-roster': {
                    if (!Array.isArray(request.input.rows))
                        throw new Error('Roster rows are required.');
                    const rows = request.input.rows.map((row) => {
                        if (!row || typeof row !== 'object')
                            throw new Error('Roster rows must contain member data.');
                        const record = row;
                        if (typeof record.name !== 'string' || typeof record.memberNo !== 'string')
                            throw new Error('Roster rows must contain a member name and number.');
                        if (record.groups !== undefined && (!Array.isArray(record.groups) || !record.groups.every((group) => typeof group === 'string'))) {
                            throw new Error('Roster groups must be text values.');
                        }
                        return { name: record.name, memberNo: record.memberNo, groups: record.groups };
                    });
                    return options.service.importRoster({ scope, rows });
                }
                case 'identity.review-member-change-request': {
                    if (typeof request.input.requestId !== 'string')
                        throw new Error('Change request is required.');
                    if (request.input.decision !== 'approved' && request.input.decision !== 'rejected')
                        throw new Error('A valid review decision is required.');
                    return options.service.reviewMemberChangeRequest({
                        scope,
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
