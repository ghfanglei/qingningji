import cloud = require('wx-server-sdk');

import { createAttendanceCloudFunction } from './cloud-function-entry.ts';

export const main = createAttendanceCloudFunction({ cloud });
