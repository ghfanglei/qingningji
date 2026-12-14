export const V2_COLLECTIONS = [
  'users',
  'organizations',
  'orgCreationRequests',
  'orgMembers',
  'courses',
  'courseOrgs',
  'permissionGrants',
  'auditLogs',
  'webLoginChallenges',
  'webSessions',
  'checkinDevices',
  'checkinSessions',
  'checkinRecords',
  'leaveRequests',
  'tasks',
  'taskParticipants',
  'taskSubmissions',
  'taskAiReviewJobs',
  'files',
  'teacherAgentPrefs',
  'agentActionDrafts',
] as const;

export interface InitCollectionsResult {
  total: number;
  created: string[];
  skipped: string[];
  failed: Array<{ name: string; error: string }>;
}

function isAlreadyExistsError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as { errCode?: number; code?: string | number; message?: string; errMsg?: string };
  if (record.errCode === -502002 || record.code === 'DATABASE_COLLECTION_EXIST') {
    return true;
  }
  const msg = `${record.errMsg ?? ''} ${record.message ?? ''}`;
  return /exist|already/i.test(msg);
}

/**
 * 幂等初始化 v2 全部 CloudBase 数据库集合：已存在的集合自动跳过，绝不覆盖旧数据。
 */
export async function initV2Collections(
  createCollection: (name: string) => Promise<unknown>
): Promise<InitCollectionsResult> {
  const created: string[] = [];
  const skipped: string[] = [];
  const failed: Array<{ name: string; error: string }> = [];

  for (const name of V2_COLLECTIONS) {
    try {
      await createCollection(name);
      created.push(name);
    } catch (err) {
      if (isAlreadyExistsError(err)) {
        skipped.push(name);
      } else {
        failed.push({
          name,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  return {
    total: V2_COLLECTIONS.length,
    created,
    skipped,
    failed,
  };
}
