"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.initCloud = initCloud;
exports.callCommand = callCommand;
exports.uploadCloudFile = uploadCloudFile;
const OWN_ENV = 'cloud1-d1gwxq3st91897b65';
const RESOURCE_APP_ID = 'wxeb311b137180221c';
const RESOURCE_ENV = 'cloud1-d9gk91ogm6d9095ed';
let sharedCloud;
function initCloud() {
    wx.cloud.init({ env: OWN_ENV, traceUser: true });
    const Cloud = wx.cloud.Cloud;
    const client = new Cloud({ resourceAppid: RESOURCE_APP_ID, resourceEnv: RESOURCE_ENV });
    sharedCloud = Promise.resolve(client.init()).then(() => client).catch((error) => { sharedCloud = undefined; throw error; });
    return sharedCloud;
}
function client() { return sharedCloud ?? initCloud(); }
async function callCommand(name, data) {
    return (await client()).callFunction({ name, data });
}
async function uploadCloudFile(options) {
    return (await client()).uploadFile(options);
}
