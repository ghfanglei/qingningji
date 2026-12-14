const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

export interface MiniProgramCodeOptions {
  appId: string;
  appSecret: string;
  request?: typeof fetch;
  now?: () => number;
}

/**
 * 生成微信小程序码（参考 legacy-v1 mini-program-code.js，支持 stable_token 缓存与 PNG 校验）。
 */
export function createMiniProgramCode({
  appId,
  appSecret,
  request = fetch,
  now = Date.now,
}: MiniProgramCodeOptions): (scene: string, page?: string) => Promise<string> {
  let cachedToken = '';
  let tokenExpiresAt = 0;

  return async (scene: string, page = 'pages/web-login/index') => {
    if (!appId || !appSecret) {
      throw new Error('Mini Program API credentials are not configured.');
    }
    if (!/^[A-Za-z0-9_-]{1,32}$/.test(scene)) {
      throw new Error('Invalid login scene.');
    }

    if (!cachedToken || now() >= tokenExpiresAt) {
      const response = await request('https://api.weixin.qq.com/cgi-bin/stable_token', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          grant_type: 'client_credential',
          appid: appId,
          secret: appSecret,
          force_refresh: false,
        }),
      });
      const result = (await response.json()) as {
        access_token?: string;
        expires_in?: number;
        errcode?: number;
      };
      if (!response.ok || !result.access_token || !Number.isFinite(result.expires_in)) {
        throw new Error(`WeChat token request failed (${result.errcode ?? response.status}).`);
      }
      cachedToken = result.access_token;
      tokenExpiresAt = now() + Math.max(0, (result.expires_in ?? 0) - 300) * 1000;
    }

    const response = await request(
      `https://api.weixin.qq.com/wxa/getwxacodeunlimit?access_token=${encodeURIComponent(cachedToken)}`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          scene,
          page,
          check_path: false,
          env_version: 'release',
          width: 280,
        }),
      }
    );

    const bytes = Buffer.from(await response.arrayBuffer());
    if (!response.ok || !bytes.subarray(0, 8).equals(PNG_SIGNATURE)) {
      let code: string | number = response.status;
      try {
        code = (JSON.parse(bytes.toString('utf8')) as { errcode?: number }).errcode ?? code;
      } catch {
        // ignore JSON parse failure for non-JSON error body
      }
      throw new Error(`WeChat Mini Program code request failed (${code}).`);
    }

    return `data:image/png;base64,${bytes.toString('base64')}`;
  };
}
