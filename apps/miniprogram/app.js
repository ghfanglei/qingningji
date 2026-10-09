"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
var cloud_1 = require("./services/cloud");
App({
    globalData: { mode: 'member', identitySession: null },
    onLaunch: function () {
        void (0, cloud_1.initCloud)().catch(function () { });
    },
});
