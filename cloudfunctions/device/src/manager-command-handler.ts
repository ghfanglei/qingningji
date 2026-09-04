import type { DeviceScope } from './repository.ts';
import { createDeviceService } from './index.ts';

type Grant = { userId: string; organizationId: string; role: 'super_admin' | 'admin' | 'member'; status: string; permissionCodes?: string[] };
type Context = { userId: string; organizationId: string; grants: Grant[] };

function requiredString(input: Record<string, unknown>, name: string) {
  const value = input[name];
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${name} is required.`);
  return value.trim();
}
function requiredNumber(input: Record<string, unknown>, name: string) {
  const value = Number(input[name]);
  if (!Number.isInteger(value)) throw new Error(`${name} is required.`);
  return value;
}

export function createDeviceManagerCommandHandler(options: { service: ReturnType<typeof createDeviceService> }) {
  function scope(context: Context): DeviceScope { return { organizationId: context.organizationId }; }
  function authorize(context: Context) {
    const grant = context.grants.find((item) => item.userId === context.userId && item.organizationId === context.organizationId && item.status === 'active');
    if (!grant || (grant.role !== 'super_admin' && grant.role !== 'admin')) throw new Error('Only an administrator can manage devices.');
    return grant;
  }
  return {
    async handle(request: { context: Context; command: string; input: Record<string, unknown> }) {
      const grant = authorize(request.context);
      switch (request.command) {
        case 'device.list': return options.service.list(scope(request.context));
        case 'device.register':
          if (grant.role !== 'super_admin') throw new Error('Only a super administrator can register devices.');
          return options.service.register(scope(request.context), { id: requiredString(request.input, 'id'), name: requiredString(request.input, 'name'), serial: requiredString(request.input, 'serial'), uuid: requiredString(request.input, 'uuid'), major: requiredNumber(request.input, 'major'), minor: requiredNumber(request.input, 'minor') });
        case 'device.bind':
          return options.service.bind(scope(request.context), requiredString(request.input, 'deviceId'), typeof request.input.managerId === 'string' ? request.input.managerId : undefined);
        default: throw new Error('Device manager command is not supported.');
      }
    },
  };
}
