export interface WxContextLike {
  FROM_APPID?: string;
  OPENID?: string;
  UNIONID?: string;
}

export interface AuthResult {
  errCode: number;
  errMsg: string;
  auth?: string;
}

export function authorizeMiniProgramContext(
  wxContext: WxContextLike,
  allowedAppId = process.env.WECHAT_MINIPROGRAM_APP_ID ?? ''
): AuthResult {
  const { FROM_APPID, OPENID, UNIONID } = wxContext;
  if (allowedAppId && FROM_APPID !== allowedAppId) {
    return { errCode: -1, errMsg: 'Source mini program is not authorized.' };
  }

  return {
    errCode: 0,
    errMsg: '',
    auth: JSON.stringify({
      sourceAppId: FROM_APPID ?? '',
      openId: OPENID ?? '',
      unionId: UNIONID ?? '',
      unionIdPending: !UNIONID,
    }),
  };
}

export async function main(event: { wxContext?: WxContextLike } = {}): Promise<AuthResult> {
  if (event.wxContext) {
    return authorizeMiniProgramContext(event.wxContext);
  }
  // 运行在微信云托管/CloudBase 环境时，动态加载 wx-server-sdk 获取 WXContext
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const cloud = require('wx-server-sdk');
  cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
  return authorizeMiniProgramContext(cloud.getWXContext());
}
