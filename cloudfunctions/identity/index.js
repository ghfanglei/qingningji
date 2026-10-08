const cloud = require('wx-server-sdk');
const { createIdentityCloudFunction } = require('./runtime/identity/src/cloud-function-entry.js');
const { createWebApi } = require('./runtime/identity/src/web-api.js');
const QRCode = require('qrcode');
const { createMiniProgramCode } = require('./mini-program-code');

const miniProgramCommand = createIdentityCloudFunction({ cloud });
const createCode = createMiniProgramCode({
  appId: process.env.WECHAT_MINIPROGRAM_APP_ID || 'wxab3ada00206265b7',
  appSecret: process.env.WECHAT_MINIPROGRAM_APP_SECRET,
  envVersion: process.env.WECHAT_MINIPROGRAM_ENV_VERSION || 'release',
});
const webApi = createWebApi({
  database: cloud.database(),
  uploadFile: (input) => cloud.uploadFile(input),
  getTempFileURL: (input) => cloud.getTempFileURL(input),
  downloadFile: (input) => cloud.downloadFile(input),
  qrDataUrl: async (challengeId) => {
    try {
      return { qrImage: await createCode(challengeId), qrMode: 'wechat' };
    } catch (error) {
      console.error('Mini Program code generation failed', error);
      return { qrImage: await QRCode.toDataURL(`qingningji-web-login:${challengeId}`, { errorCorrectionLevel: 'M', margin: 2, width: 240 }), qrMode: 'in-app' };
    }
  },
});

exports.main = (event) => event && event.httpMethod ? webApi(event) : miniProgramCommand(event);
