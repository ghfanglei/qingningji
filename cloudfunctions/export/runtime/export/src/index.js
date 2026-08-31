"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createManagerExportQueryService = exports.createCloudBaseManagerExportSources = exports.createCloudBaseExportContextResolver = exports.createExportCloudFunction = exports.createExportCommandHandler = void 0;
exports.createExportService = createExportService;
var command_handler_ts_1 = require("./command-handler.js");
Object.defineProperty(exports, "createExportCommandHandler", { enumerable: true, get: function () { return command_handler_ts_1.createExportCommandHandler; } });
var cloud_function_entry_ts_1 = require("./cloud-function-entry.js");
Object.defineProperty(exports, "createExportCloudFunction", { enumerable: true, get: function () { return cloud_function_entry_ts_1.createExportCloudFunction; } });
var cloudbase_context_resolver_ts_1 = require("./cloudbase-context-resolver.js");
Object.defineProperty(exports, "createCloudBaseExportContextResolver", { enumerable: true, get: function () { return cloudbase_context_resolver_ts_1.createCloudBaseExportContextResolver; } });
var cloudbase_sources_ts_1 = require("./cloudbase-sources.js");
Object.defineProperty(exports, "createCloudBaseManagerExportSources", { enumerable: true, get: function () { return cloudbase_sources_ts_1.createCloudBaseManagerExportSources; } });
var manager_query_ts_1 = require("./manager-query.js");
Object.defineProperty(exports, "createManagerExportQueryService", { enumerable: true, get: function () { return manager_query_ts_1.createManagerExportQueryService; } });
function createExportService(options) {
    const jobs = new Map();
    let nextId = 1;
    return {
        create(input) {
            const job = { id: `export-${nextId++}`, groupIds: input.requestedGroupIds.filter((id) => input.authorizedGroupIds.includes(id)), kind: input.kind, status: 'queued' };
            jobs.set(job.id, job);
            return job;
        },
        complete(input) { const job = { id: input.id, groupIds: [], kind: 'unknown', status: 'completed', expiresAt: input.expiresAt }; jobs.set(job.id, job); return job; },
        download(input) { const job = jobs.get(input.id); if (!job || job.status !== 'completed')
            throw new Error('Export is not ready.'); if (job.expiresAt && options.now() > job.expiresAt)
            throw new Error('Export download has expired.'); return { url: `private://exports/${job.id}` }; },
    };
}
