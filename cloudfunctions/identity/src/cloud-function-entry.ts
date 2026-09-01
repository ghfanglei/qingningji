import { createPersistentIdentityCommandHandler } from './persistent-command-handler.ts';
import { createPersistentMemberService } from './persistent-member-service.ts';
import { createCloudBaseIdentityRepository } from './cloudbase-repository.ts';

type Cloud = { DYNAMIC_CURRENT_ENV?: unknown; init(options: { env?: unknown }): void; database(): any; getWXContext(): { OPENID?: string } };

export function createIdentityCloudFunction({ cloud, now = () => new Date() }: { cloud: Cloud; now?: () => Date }) {
  cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
  const database = cloud.database();
  const repository = createCloudBaseIdentityRepository({ database });
  const service = createPersistentMemberService({ repository, idGenerator: () => `member-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, now });
  const handler = createPersistentIdentityCommandHandler({ service, now });
  return async (event: Record<string, unknown>) => {
    const userId = cloud.getWXContext().OPENID;
    if (!userId) throw new Error('A trusted WeChat identity is required.');
    if (typeof event.command !== 'string' || !event.command) throw new Error('Identity command is required.');
    const organizationId = typeof event.organizationId === 'string' ? event.organizationId : undefined;
    const grants = organizationId ? ((await database.collection('roleGrants').where({ userId, organizationId, status: 'active' }).limit(100).get()).data ?? []) : [];
    const input = { ...event, organizationId } as Record<string, unknown>;
    if (event.command === 'claimMember') {
      if (!organizationId || typeof event.name !== 'string' || typeof event.memberNo !== 'string') throw new Error('Organization, name and member number are required.');
      const matches = (await database.collection('memberProfiles').where({ organizationId, name: event.name.trim(), memberNo: event.memberNo.trim() }).limit(2).get()).data ?? [];
      if (matches.length !== 1) throw new Error('Member roster record was not found.');
      const claimed = await repository.claimMember({ organizationId, managerId: String(matches[0].managerId), memberId: String(matches[0].id ?? matches[0]._id), userId });
      if (!claimed) throw new Error('Member roster record is already claimed.');
      return { memberProfileId: claimed.id, userId: claimed.userId };
    }
    return handler.handle({ context: { userId, grants: grants as any }, command: event.command, input });
  };
}
