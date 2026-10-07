"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const cloud_1 = require("./services/cloud");
App({
    globalData: { mode: 'member', identitySession: null },
    onLaunch() {
        void (0, cloud_1.initCloud)().catch(() => { });
    },
});
