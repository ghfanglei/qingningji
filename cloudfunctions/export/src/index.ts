type ExportJob = { id: string; groupIds: string[]; kind: string; status: 'queued' | 'completed'; expiresAt?: string };

export { createExportCommandHandler } from './command-handler.ts';
export { createExportCloudFunction } from './cloud-function-entry.ts';
export { createCloudBaseExportContextResolver } from './cloudbase-context-resolver.ts';
export { createCloudBaseManagerExportSources } from './cloudbase-sources.ts';
export { createManagerExportQueryService } from './manager-query.ts';
export type { ExportCloudDatabase } from './cloudbase-sources.ts';
export type { ExportColumn, ExportKind, ExportScope, ManagerExportSources } from './manager-query.ts';

export function createExportService(options: { now: () => string }) {
  const jobs = new Map<string, ExportJob>();
  let nextId = 1;
  return {
    create(input: { requestedGroupIds: string[]; authorizedGroupIds: string[]; kind: string }) {
      const job = { id: `export-${nextId++}`, groupIds: input.requestedGroupIds.filter((id) => input.authorizedGroupIds.includes(id)), kind: input.kind, status: 'queued' as const };
      jobs.set(job.id, job);
      return job;
    },
    complete(input: { id: string; expiresAt: string }) { const job = { id: input.id, groupIds: [], kind: 'unknown', status: 'completed' as const, expiresAt: input.expiresAt }; jobs.set(job.id, job); return job; },
    download(input: { id: string }) { const job = jobs.get(input.id); if (!job || job.status !== 'completed') throw new Error('Export is not ready.'); if (job.expiresAt && options.now() > job.expiresAt) throw new Error('Export download has expired.'); return { url: `private://exports/${job.id}` }; },
  };
}
