import { authorize, type AuthorizationGrant } from '../../_shared/src/authorize.ts';

type Clock = () => Date;

type ManagerApplication = {
  id: string;
  applicantUserId: string;
  organizationId: string;
  purpose: string;
  status: 'pending' | 'approved' | 'rejected';
};

export function createOrganizationService(options: { now: Clock }) {
  const applications = new Map<string, ManagerApplication>();
  let nextApplicationId = 1;

  return {
    applyForManager(input: { applicantUserId: string; organizationId: string; purpose: string }) {
      if (!input.purpose.trim()) throw new Error('Application purpose is required.');
      const application: ManagerApplication = {
        id: `manager-application-${nextApplicationId++}`,
        applicantUserId: input.applicantUserId,
        organizationId: input.organizationId,
        purpose: input.purpose.trim(),
        status: 'pending',
      };
      applications.set(application.id, application);
      return application;
    },

    reviewManagerApplication(input: {
      reviewerUserId: string;
      grants: AuthorizationGrant[];
      applicationId: string;
      decision: 'approved' | 'rejected';
      groupIds: string[];
      permissionCodes: string[];
      effectiveTo: string;
    }) {
      const application = applications.get(input.applicationId);
      if (!application || application.status !== 'pending') throw new Error('Manager application is not pending.');
      authorize({
        userId: input.reviewerUserId,
        organizationId: application.organizationId,
        on: options.now().toISOString().slice(0, 10),
        grants: input.grants,
      });
      const reviewerGrant = input.grants.find((grant) => grant.userId === input.reviewerUserId && grant.organizationId === application.organizationId);
      if (reviewerGrant?.role !== 'super_admin') throw new Error('Only a super administrator can review manager applications.');

      application.status = input.decision;
      if (input.decision === 'rejected') return application;
      if (input.groupIds.length === 0 || input.permissionCodes.length === 0 || !input.effectiveTo) {
        throw new Error('Approved manager grants require groups, permissions, and an effective end date.');
      }
      return {
        userId: application.applicantUserId,
        organizationId: application.organizationId,
        role: 'admin' as const,
        status: 'active' as const,
        effectiveFrom: options.now().toISOString().slice(0, 10),
        effectiveTo: input.effectiveTo,
        groupIds: input.groupIds,
        permissionCodes: input.permissionCodes,
      };
    },

    grantInteractionAssist(input: {
      granterUserId: string;
      grants: AuthorizationGrant[];
      organizationId: string;
      groupId: string;
      recipientUserId: string;
      activityId: string;
      expiresAt: string;
    }) {
      authorize({
        userId: input.granterUserId,
        organizationId: input.organizationId,
        on: options.now().toISOString().slice(0, 10),
        requiredPermission: 'interaction.manage',
        targetGroupId: input.groupId,
        grants: input.grants,
      });
      return {
        organizationId: input.organizationId,
        recipientUserId: input.recipientUserId,
        permissionCode: 'interaction.assist' as const,
        activityId: input.activityId,
        expiresAt: input.expiresAt,
      };
    },
  };
}
