"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createIdentityCloudFunction = createIdentityCloudFunction;
const persistent_command_handler_ts_1 = require("./persistent-command-handler.js");
const persistent_member_service_ts_1 = require("./persistent-member-service.js");
const cloudbase_repository_ts_1 = require("./cloudbase-repository.js");
const wechat_session_ts_1 = require("./wechat-session.js");
const web_login_ts_1 = require("./web-login.js");
const manager_applications_ts_1 = require("./manager-applications.js");
const claim_member_identity_ts_1 = require("./claim-member-identity.js");
const checkin_ts_1 = require("./checkin.js");
function createIdentityCloudFunction({ cloud, now = () => new Date() }) {
    cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
    const database = cloud.database();
    const repository = (0, cloudbase_repository_ts_1.createCloudBaseIdentityRepository)({ database });
    const service = (0, persistent_member_service_ts_1.createPersistentMemberService)({ repository, idGenerator: () => `member-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, now });
    const handler = (0, persistent_command_handler_ts_1.createPersistentIdentityCommandHandler)({ service, now });
    const sessions = (0, wechat_session_ts_1.createWeChatSessionService)({ database, now });
    const webLogin = (0, web_login_ts_1.createWebLoginService)({ database, now });
    const managerApplications = (0, manager_applications_ts_1.createManagerApplications)({ database, now });
    const checkin = (0, checkin_ts_1.createCheckinService)({ database, now });
    return async (event) => {
        const wxContext = cloud.getWXContext();
        const openId = wxContext.FROM_APPID
            ? wxContext.FROM_APPID === 'wxab3ada00206265b7' && wxContext.FROM_OPENID
            : wxContext.OPENID;
        if (!openId)
            throw new Error('A trusted WeChat identity is required.');
        if (typeof event.command !== 'string' || !event.command)
            throw new Error('Identity command is required.');
        const session = await sessions.signIn(openId);
        const userId = session.userId;
        if (event.command === 'identity.session')
            return session;
        if (event.command === 'checkin.mine')
            return checkin.memberSessions({ userId });
        if (event.command === 'checkin.submit')
            return checkin.checkIn({ userId, sessionId: String(event.sessionId ?? ''), beacon: { uuid: String(event.uuid ?? ''), major: Number(event.major), minor: Number(event.minor), rssi: Number(event.rssi) } });
        if (event.command === 'checkin.leave-submit')
            return checkin.requestLeave({ userId, sessionId: String(event.sessionId ?? ''), reason: String(event.reason ?? ''), proofFileId: String(event.proofFileId ?? '') });
        if (event.command === 'identity.manager-application.submit') {
            if (typeof event.organizationId !== 'string' || typeof event.purpose !== 'string')
                throw new Error('请填写组织和管理用途。');
            return managerApplications.submit({ userId, organizationId: event.organizationId, purpose: event.purpose, applicantName: typeof event.applicantName === 'string' ? event.applicantName : '', memberNo: typeof event.memberNo === 'string' ? event.memberNo : '' });
        }
        if (event.command === 'identity.manager-application.mine') {
            if (typeof event.organizationId !== 'string')
                throw new Error('请选择组织。');
            return managerApplications.mine({ userId, organizationId: event.organizationId });
        }
        if (event.command === 'identity.confirm-web-login') {
            if (typeof event.challengeId !== 'string')
                throw new Error('Login challenge is required.');
            return webLogin.confirm({ challengeId: event.challengeId, userId });
        }
        const organizationId = typeof event.organizationId === 'string' ? event.organizationId : undefined;
        const grants = organizationId ? ((await database.collection('roleGrants').where({ userId, organizationId, status: 'active' }).limit(100).get()).data ?? []) : [];
        const input = { ...event, organizationId };
        if (event.command === 'claimMember') {
            if (typeof event.name !== 'string' || typeof event.memberNo !== 'string')
                throw new Error('Name and member number are required.');
            return (0, claim_member_identity_ts_1.claimMemberIdentity)({ database, repository, userId, organizationId, name: event.name, memberNo: event.memberNo, now });
        }
        return handler.handle({ context: { userId, grants: grants }, command: event.command, input });
    };
}
