const cloud = require('wx-server-sdk');
const { createIdentityCloudFunction } = require('./runtime/identity/src/cloud-function-entry.js');
exports.main = createIdentityCloudFunction({ cloud });
