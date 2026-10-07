"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createExportCommandHandler = createExportCommandHandler;
const authorize_ts_1 = require("../../_shared/src/authorize.js");
function exportKindFrom(input) {
    if (input.kind === 'members' || input.kind === 'tasks' || input.kind === 'submissions')
        return input.kind;
    throw new Error('Export kind is not supported.');
}
function createExportCommandHandler(options) {
    return {
        async handle(request) {
            if (request.command !== 'export.query')
                throw new Error('Export command is not supported.');
            (0, authorize_ts_1.authorize)({
                userId: request.context.userId,
                organizationId: request.context.organizationId,
                on: options.now().toISOString().slice(0, 10),
                requiredPermission: 'export.manage',
                grants: request.context.grants,
            });
            const kind = exportKindFrom(request.input);
            return options.service.query({
                scope: { organizationId: request.context.organizationId, managerId: request.context.userId },
                kind,
            });
        },
    };
}
