import cloud = require('wx-server-sdk');

import { createExportCloudFunction } from './cloud-function-entry.ts';

export const main = createExportCloudFunction({ cloud });
