"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createDeviceManagerCommandHandler = createDeviceManagerCommandHandler;
function requiredString(input, name) {
    const value = input[name];
    if (typeof value !== 'string' || !value.trim())
        throw new Error(`${name} is required.`);
    return value.trim();
}
function requiredNumber(input, name) {
    const value = Number(input[name]);
    if (!Number.isInteger(value))
        throw new Error(`${name} is required.`);
    return value;
}
function createDeviceManagerCommandHandler(options) {
    function scope(context) { return { organizationId: context.organizationId }; }
    function authorize(context) {
        const grant = context.grants.find((item) => item.userId === context.userId && item.organizationId === context.organizationId && item.status === 'active');
        if (!grant || (grant.role !== 'super_admin' && grant.role !== 'admin'))
            throw new Error('Only an administrator can manage devices.');
        return grant;
    }
    return {
        async handle(request) {
            const grant = authorize(request.context);
            switch (request.command) {
                case 'device.list': return options.service.list(scope(request.context));
                case 'device.register':
                    if (grant.role !== 'super_admin')
                        throw new Error('Only a super administrator can register devices.');
                    return options.service.register(scope(request.context), { id: requiredString(request.input, 'id'), name: requiredString(request.input, 'name'), serial: requiredString(request.input, 'serial'), uuid: requiredString(request.input, 'uuid'), major: requiredNumber(request.input, 'major'), minor: requiredNumber(request.input, 'minor') });
                case 'device.bind':
                    return options.service.bind(scope(request.context), requiredString(request.input, 'deviceId'), typeof request.input.managerId === 'string' ? request.input.managerId : undefined);
                default: throw new Error('Device manager command is not supported.');
            }
        },
    };
}
