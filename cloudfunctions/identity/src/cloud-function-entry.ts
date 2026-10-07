import { createPersistentIdentityCommandHandler } from './persistent-command-handler.ts';
import { createPersistentMemberService } from './persistent-member-service.ts';
import { createCloudBaseIdentityRepository } from './cloudbase-repository.ts';
import { createWeChatSessionService } from './wechat-session.ts';
import { createWebLoginService } from './web-login.ts';
import { createManagerApplications } from './manager-applications.ts';
import { claimMemberIdentity } from './claim-member-identity.ts';
import { createCheckinService } from './checkin.ts';

type Cloud = { DYNAMIC_CURRENT_ENV?: unknown; init(options: { env?: unknown }): void; database(): any; getWXContext(): { OPENID?: string; FROM_OPENID?: string; FROM_APPID?: string } };

export function createIdentityCloudFunction({ cloud, now = () => new Date() }: { cloud: Cloud; now?: () => Date }) {
  cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
  const database = cloud.database();
  const repository = createCloudBaseIdentityRepository({ database });
  const service = createPersistentMemberService({ repository, idGenerator: () => `member-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, now });
  const handler = createPersistentIdentityCommandHandler({ service, now });
  const sessions = createWeChatSessionService({ database, now });
  const webLogin = createWebLoginService({ database, now });
  const managerApplications = createManagerApplications({ database, now });
  const checkin = createCheckinService({ database, now });
  return async (event: Record<string, unknown>) => {
    const wxContext = cloud.getWXContext();
    const openId = wxContext.FROM_APPID
      ? wxContext.FROM_APPID === 'wxab3ada00206265b7' && wxContext.FROM_OPENID
      : wxContext.OPENID;
    if (!openId) throw new Error('A trusted WeChat identity is required.');
    if (typeof event.command !== 'string' || !event.command) throw new Error('Identity command is required.');
    const session = await sessions.signIn(openId);
    const userId = session.userId;
    if (event.command === 'identity.session') return session;
    if (event.command === 'checkin.mine') return checkin.memberSessions({ userId });
    if (event.command === 'checkin.submit') return checkin.checkIn({ userId, sessionId: String(event.sessionId ?? ''), beacon: { uuid: String(event.uuid ?? ''), major: Number(event.major), minor: Number(event.minor), rssi: Number(event.rssi) } });
    if (event.command === 'checkin.leave-submit') return checkin.requestLeave({ userId, sessionId: String(event.sessionId ?? ''), reason: String(event.reason ?? ''), proofFileId: String(event.proofFileId ?? '') });
    if (event.command === 'identity.manager-application.submit') {
      if (typeof event.organizationId !== 'string' || typeof event.purpose !== 'string') throw new Error('请填写组织和管理用途。');
      return managerApplications.submit({ userId, organizationId: event.organizationId, purpose: event.purpose, applicantName: typeof event.applicantName === 'string' ? event.applicantName : '', memberNo: typeof event.memberNo === 'string' ? event.memberNo : '' });
    }
    if (event.command === 'identity.manager-application.mine') {
      if (typeof event.organizationId !== 'string') throw new Error('请选择组织。');
      return managerApplications.mine({ userId, organizationId: event.organizationId });
    }
    if (event.command === 'identity.confirm-web-login') {
      if (typeof event.challengeId !== 'string') throw new Error('Login challenge is required.');
      return webLogin.confirm({ challengeId: event.challengeId, userId });
    }
    const organizationId = typeof event.organizationId === 'string' ? event.organizationId : undefined;
    const grants = organizationId ? ((await database.collection('roleGrants').where({ userId, organizationId, status: 'active' }).limit(100).get()).data ?? []) : [];
    const input = { ...event, organizationId } as Record<string, unknown>;
    if (event.command === 'claimMember') {
      if (typeof event.name !== 'string' || typeof event.memberNo !== 'string') throw new Error('Name and member number are required.');
      return claimMemberIdentity({ database, repository, userId, organizationId, name: event.name, memberNo: event.memberNo, now });
    }
    return handler.handle({ context: { userId, grants: grants as any }, command: event.command, input });
  };
}
