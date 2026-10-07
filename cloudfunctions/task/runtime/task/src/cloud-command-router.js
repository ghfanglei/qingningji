"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createTaskCloudCommandRouter = createTaskCloudCommandRouter;
function isPromise(value) {
    return Boolean(value && typeof value.then === 'function');
}
function createTaskCloudCommandRouter(options) {
    function route(context, event) {
        if (!context)
            throw new Error('Authenticated task context was not found.');
        const request = { context, command: event.command, input: event.input ?? {} };
        return context.kind === 'member'
            ? options.memberHandler.handle(request)
            : options.managerHandler.handle(request);
    }
    return {
        handle(event) {
            const selection = {
                ...(event.organizationId ? { organizationId: event.organizationId } : {}),
                ...(event.managerId ? { managerId: event.managerId } : {}),
            };
            const context = options.resolveContext(event.openId, selection);
            return isPromise(context)
                ? context.then((resolved) => route(resolved, event))
                : route(context, event);
        },
    };
}
