"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createExportCloudFunction = createExportCloudFunction;
const cloudbase_context_resolver_ts_1 = require("./cloudbase-context-resolver.js");
const cloudbase_sources_ts_1 = require("./cloudbase-sources.js");
const command_handler_ts_1 = require("./command-handler.js");
const manager_query_ts_1 = require("./manager-query.js");
function commandFrom(event) {
    if (typeof event.command !== 'string' || !event.command)
        throw new Error('Export command is required.');
    return event.command;
}
function inputFrom(event) {
    const reserved = new Set(['command', 'input', 'openId', 'organizationId', 'managerId']);
    const flatInput = Object.fromEntries(Object.entries(event).filter(([key]) => !reserved.has(key)));
    if (event.input === undefined)
        return flatInput;
    if (!event.input || typeof event.input !== 'object' || Array.isArray(event.input))
        throw new Error('Export command input must be an object.');
    return { ...flatInput, ...event.input };
}
function createExportCloudFunction({ cloud, now = () => new Date() }) {
    cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
    const database = cloud.database();
    const service = (0, manager_query_ts_1.createManagerExportQueryService)({ sources: (0, cloudbase_sources_ts_1.createCloudBaseManagerExportSources)({ database }), now });
    const handler = (0, command_handler_ts_1.createExportCommandHandler)({ service, now });
    const resolveContext = (0, cloudbase_context_resolver_ts_1.createCloudBaseExportContextResolver)({ database, now });
    return async function main(event) {
        const wxContext = cloud.getWXContext();
        const openId = wxContext.FROM_APPID
            ? wxContext.FROM_APPID === 'wxab3ada00206265b7' && wxContext.FROM_OPENID
            : wxContext.OPENID;
        if (!openId)
            throw new Error('A trusted WeChat identity is required.');
        const organizationId = typeof event.organizationId === 'string' && event.organizationId ? event.organizationId : undefined;
        const context = await resolveContext(openId, organizationId);
        if (!context)
            throw new Error('An authorized administrator workspace is required.');
        return handler.handle({ context, command: commandFrom(event), input: inputFrom(event) });
    };
}
