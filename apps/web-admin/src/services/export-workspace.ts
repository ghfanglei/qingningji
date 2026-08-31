import { apiCommand } from './api.ts';

export type ExportKind = 'members' | 'tasks' | 'submissions' | 'attendance';
export type ExportResult = {
  kind: ExportKind;
  generatedAt: string;
  columns: { key: string; label: string }[];
  rows: Record<string, string | number>[];
};

type Command = (command: string, input: Record<string, unknown>) => Promise<unknown>;

export function createExportWorkspaceGateway(command: Command = apiCommand) {
  return {
    query(kind: ExportKind, options: Record<string, unknown> = {}) {
      const activityId = typeof options.activityId === 'string' && options.activityId ? options.activityId : undefined;
      return command('export.query', { kind, ...(activityId ? { activityId } : {}) }) as Promise<ExportResult>;
    },
  };
}
