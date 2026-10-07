import cloud from 'wx-server-sdk';
import { createDeviceCloudFunction } from './cloud-function-entry.ts';
import { createDeviceContextResolver } from './cloudbase-context-resolver.ts';
import { createCloudBaseDeviceRepository } from './cloudbase-repository.ts';
import { createDeviceService } from './index.ts';

const database = cloud.database();
export const main = createDeviceCloudFunction({ cloud, service: createDeviceService(createCloudBaseDeviceRepository({ database })), resolveContext: createDeviceContextResolver({ database }) });
