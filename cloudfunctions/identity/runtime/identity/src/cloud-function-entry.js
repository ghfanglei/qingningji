"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createIdentityCloudFunction = createIdentityCloudFunction;
const persistent_command_handler_ts_1 = require("./persistent-command-handler.js");
const persistent_member_service_ts_1 = require("./persistent-member-service.js");
const cloudbase_repository_ts_1 = require("./cloudbase-repository.js");
function createIdentityCloudFunction({ cloud, now = () => new Date() }) {
    cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
    const database = cloud.database();
    const repository = (0, cloudbase_repository_ts_1.createCloudBaseIdentityRepository)({ database });
    const service = (0, persistent_member_service_ts_1.createPersistentMemberService)({ repository, idGenerator: () => `member-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, now });
    const handler = (0, persistent_command_handler_ts_1.createPersistentIdentityCommandHandler)({ service, now });
    return async (event) => {
        const userId = cloud.getWXContext().OPENID;
        if (!userId)
            throw new Error('A trusted WeChat identity is required.');
        if (typeof event.command !== 'string' || !event.command)
            throw new Error('Identity command is required.');
        const organizationId = typeof event.organizationId === 'string' ? event.organizationId : undefined;
        const grants = organizationId ? ((await database.collection('roleGrants').where({ userId, organizationId, status: 'active' }).limit(100).get()).data ?? []) : [];
        const input = { ...event, organizationId };
        return handler.handle({ context: { userId, grants: grants }, command: event.command, input });
    };
}
