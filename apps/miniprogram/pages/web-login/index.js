"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const cloud_1 = require("../../services/cloud");
const web_login_1 = require("../../services/web-login");
const validChallenge = (value) => /^[A-Za-z0-9_-]{22}$/.test(value);
Page({
    data: { challengeId: '', submitting: false, completed: false, error: '', contentTop: 68 },
    onLoad(options) {
        const menu = wx.getMenuButtonBoundingClientRect();
        this.setData({ contentTop: Math.max(68, menu.bottom + 16) });
        let challengeId = '';
        try {
            challengeId = decodeURIComponent(options.scene ?? options.challengeId ?? '');
        }
        catch { /* Invalid scene. */ }
        this.setData({ challengeId: validChallenge(challengeId) ? challengeId : '', error: validChallenge(challengeId) ? '' : '登录二维码无效，请刷新网页后重试。' });
    },
    async confirmLogin() {
        if (!this.data.challengeId || this.data.submitting || this.data.completed)
            return;
        this.setData({ submitting: true, error: '' });
        try {
            const response = await (0, cloud_1.callCommand)('identity', { command: 'identity.confirm-web-login', challengeId: this.data.challengeId });
            const result = response?.result ?? response;
            if (result?.status !== 'confirmed')
                throw new Error('WEB_LOGIN_CONFIRM_FAILED');
            this.setData({ completed: true });
        }
        catch (error) {
            this.setData({ error: (0, web_login_1.webLoginScanError)(error) });
        }
        finally {
            this.setData({ submitting: false });
        }
    },
});
