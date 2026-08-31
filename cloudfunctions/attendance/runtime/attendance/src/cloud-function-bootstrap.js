"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.main = void 0;
const cloud = require("wx-server-sdk");
const cloud_function_entry_ts_1 = require("./cloud-function-entry.js");
exports.main = (0, cloud_function_entry_ts_1.createAttendanceCloudFunction)({ cloud });
