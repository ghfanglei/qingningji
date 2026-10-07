import { apiCommand } from './api.ts';

export type ExportKind = 'members' | 'tasks' | 'submissions';
export type ExportResult = {
  kind: ExportKind;
  generatedAt: string;
  columns: { key: string; label: string }[];
  rows: Record<string, string | number>[];
};

type Command = (command: string, input: Record<string, unknown>) => Promise<unknown>;

export function createExportWorkspaceGateway(command: Command = apiCommand) {
  return {
    query(kind: ExportKind) {
      return command('export.query', { kind }) as Promise<ExportResult>;
    },
  };
}
