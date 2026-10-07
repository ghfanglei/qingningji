const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

exports.main = async () => {
  const { FROM_APPID } = cloud.getWXContext();
  if (FROM_APPID !== 'wxab3ada00206265b7') {
    return { errCode: -1, errMsg: 'Source mini program is not authorized.' };
  }
  return { errCode: 0, errMsg: '', auth: JSON.stringify({ sourceAppId: FROM_APPID }) };
};
