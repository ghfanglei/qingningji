"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.challengeIdFromScan = challengeIdFromScan;
exports.scanAndConfirmWebLogin = scanAndConfirmWebLogin;
exports.webLoginScanError = webLoginScanError;
exports.identityLoadError = identityLoadError;
function challengeIdFromScan(value) {
    const match = /^qingningji-web-login:([A-Za-z0-9_-]{8,})$/.exec(value.trim());
    return match?.[1];
}
async function scanAndConfirmWebLogin({ scan, confirm, submit }) {
    const scanned = await scan();
    const challengeId = challengeIdFromScan(scanned.result);
    if (!challengeId)
        throw new Error('INVALID_WEB_LOGIN_QR');
    if (!(await confirm()).confirm)
        return 'cancelled';
    const response = await submit(challengeId);
    const result = response?.result ?? response;
    if (result?.status !== 'confirmed')
        throw new Error('WEB_LOGIN_CONFIRM_FAILED');
    return 'confirmed';
}
function cloudError(error) {
    const value = error;
    const message = error instanceof Error ? error.message : String(value?.errMsg ?? error ?? '');
    const code = value?.errCode ?? value?.code;
    return { message, suffix: typeof code === 'number' || (typeof code === 'string' && /^[A-Za-z0-9_-]{1,32}$/.test(code)) ? `（错误码 ${code}）` : '' };
}
function webLoginScanError(error) {
    const { message, suffix } = cloudError(error);
    const detail = `${message} ${suffix}`;
    if (/cancel/i.test(message))
        return '';
    if (message === 'INVALID_WEB_LOGIN_QR')
        return '这不是青柠集网页登录二维码。';
    if (/-601012|resourceAppid|cloudbase_auth|shared environment/i.test(detail))
        return '共享云环境授权失败，请联系管理员检查环境共享设置。';
    if (/INVALID_ENV|environment not found|no cloud environment/i.test(message))
        return '小程序未关联云开发环境，请联系管理员检查环境配置。';
    if (/Login QR has expired|already been used/i.test(message))
        return '网页二维码已失效，请刷新网页后重新扫码。';
    return `网页登录确认失败${suffix}，小程序未能连接身份服务。`;
}
function identityLoadError(error) {
    const { message, suffix } = cloudError(error);
    const detail = `${message} ${suffix}`;
    if (/-601012|resourceAppid|cloudbase_auth|shared environment/i.test(detail))
        return '微信身份读取失败：共享云环境授权未通过';
    if (/INVALID_ENV|environment not found|no cloud environment/i.test(message))
        return '微信身份读取失败：小程序未关联云开发环境';
    if (/trusted WeChat identity|OPENID/i.test(message))
        return '微信身份读取失败：云端未收到微信身份';
    return `微信身份读取失败${suffix}，请检查云环境连接`;
}
