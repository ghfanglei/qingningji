const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const JPEG_SIGNATURE = Buffer.from([255, 216, 255]);

function imageMediaType(bytes) {
  if (bytes.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) return 'image/png';
  if (bytes.subarray(0, JPEG_SIGNATURE.length).equals(JPEG_SIGNATURE)) return 'image/jpeg';
  return '';
}

function createMiniProgramCode({ appId, appSecret, envVersion = 'release', request = fetch, now = Date.now }) {
  if (!['develop', 'trial', 'release'].includes(envVersion)) throw new Error('Invalid Mini Program environment version.');
  let cachedToken = '';
  let tokenExpiresAt = 0;

  return async (scene) => {
    if (!appId || !appSecret) throw new Error('Mini Program API credentials are not configured.');
    if (!/^[A-Za-z0-9_-]{22}$/.test(scene)) throw new Error('Invalid login scene.');
    if (!cachedToken || now() >= tokenExpiresAt) {
      const response = await request('https://api.weixin.qq.com/cgi-bin/stable_token', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ grant_type: 'client_credential', appid: appId, secret: appSecret, force_refresh: false }),
      });
      const result = await response.json();
      if (!response.ok || !result.access_token || !Number.isFinite(result.expires_in)) throw new Error(`WeChat token request failed (${result.errcode ?? response.status}).`);
      cachedToken = result.access_token;
      tokenExpiresAt = now() + Math.max(0, result.expires_in - 300) * 1000;
    }
    const response = await request(`https://api.weixin.qq.com/wxa/getwxacodeunlimit?access_token=${encodeURIComponent(cachedToken)}`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ scene, page: 'pages/web-login/index', check_path: false, env_version: envVersion, width: 280 }),
    });
    const bytes = Buffer.from(await response.arrayBuffer());
    const mediaType = imageMediaType(bytes);
    if (!response.ok || !mediaType) {
      let code = response.status;
      try { code = JSON.parse(bytes.toString('utf8')).errcode ?? code; } catch { /* Unexpected response. */ }
      throw new Error(`WeChat Mini Program code request failed (${code}).`);
    }
    return `data:${mediaType};base64,${bytes.toString('base64')}`;
  };
}

module.exports = { createMiniProgramCode };
