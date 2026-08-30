import cloud = require('wx-server-sdk');

import { createTaskCloudFunction } from './cloud-function-entry.ts';

export const main = createTaskCloudFunction({ cloud });
