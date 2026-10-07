"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createDeviceCloudFunction = createDeviceCloudFunction;
const manager_command_handler_ts_1 = require("./manager-command-handler.js");
function createDeviceCloudFunction({ cloud, service, resolveContext }) {
    cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
    const handler = (0, manager_command_handler_ts_1.createDeviceManagerCommandHandler)({ service });
    return async function main(event) {
        const openId = cloud.getWXContext().OPENID;
        if (!openId)
            throw new Error('A trusted WeChat identity is required.');
        if (typeof event.command !== 'string' || !event.command)
            throw new Error('Device command is required.');
        const input = event.input && typeof event.input === 'object' && !Array.isArray(event.input) ? event.input : Object.fromEntries(Object.entries(event).filter(([key]) => !['command', 'input', 'organizationId'].includes(key)));
        const organizationId = typeof event.organizationId === 'string' && event.organizationId ? event.organizationId : undefined;
        const context = await resolveContext(openId, organizationId);
        if (!context)
            throw new Error('An authorized administrator workspace is required.');
        return handler.handle({ context, command: event.command, input });
    };
}
