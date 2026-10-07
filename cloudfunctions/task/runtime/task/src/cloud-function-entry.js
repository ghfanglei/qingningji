"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createTaskCloudFunction = createTaskCloudFunction;
const cloud_command_router_ts_1 = require("./cloud-command-router.js");
const cloudbase_context_resolver_ts_1 = require("./cloudbase-context-resolver.js");
const cloudbase_repository_ts_1 = require("./cloudbase-repository.js");
const persistent_manager_command_handler_ts_1 = require("./persistent-manager-command-handler.js");
const persistent_member_command_handler_ts_1 = require("./persistent-member-command-handler.js");
const persistent_task_service_ts_1 = require("./persistent-task-service.js");
const participant_validator_ts_1 = require("./participant-validator.js");
function commandFrom(event) {
    if (typeof event.command !== 'string' || !event.command)
        throw new Error('Task command is required.');
    return event.command;
}
function inputFrom(event) {
    const reserved = new Set(['command', 'input', 'openId', 'organizationId', 'managerId']);
    const flatInput = Object.fromEntries(Object.entries(event).filter(([key]) => !reserved.has(key)));
    if (event.input === undefined)
        return flatInput;
    if (!event.input || typeof event.input !== 'object' || Array.isArray(event.input))
        throw new Error('Task command input must be an object.');
    return { ...flatInput, ...event.input };
}
function createTaskCloudFunction({ cloud, now = () => new Date(), }) {
    cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
    const database = cloud.database();
    const service = (0, persistent_task_service_ts_1.createPersistentTaskService)({ repository: (0, cloudbase_repository_ts_1.createCloudBaseTaskRepository)({ database, now }), now });
    const router = (0, cloud_command_router_ts_1.createTaskCloudCommandRouter)({
        resolveContext: (0, cloudbase_context_resolver_ts_1.createCloudBaseTaskContextResolver)({ database, now }),
        memberHandler: (0, persistent_member_command_handler_ts_1.createPersistentTaskMemberCommandHandler)({ service, now, getTempFileURL: cloud.getTempFileURL?.bind(cloud) }),
        managerHandler: (0, persistent_manager_command_handler_ts_1.createPersistentTaskManagerCommandHandler)({ service, now, validateParticipants: (0, participant_validator_ts_1.createParticipantValidator)(database) }),
    });
    return async function main(event) {
        const wxContext = cloud.getWXContext();
        const openId = wxContext.FROM_APPID
            ? wxContext.FROM_APPID === 'wxab3ada00206265b7' && wxContext.FROM_OPENID
            : wxContext.OPENID;
        if (!openId)
            throw new Error('A trusted WeChat identity is required.');
        return router.handle({
            openId,
            command: commandFrom(event),
            input: inputFrom(event),
            ...(typeof event.organizationId === 'string' && event.organizationId ? { organizationId: event.organizationId } : {}),
            ...(typeof event.managerId === 'string' && event.managerId ? { managerId: event.managerId } : {}),
        });
    };
}
