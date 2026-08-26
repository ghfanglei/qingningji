type FileRecord = { id: string; organizationId: string; ownerUserId: string; path: string; deleted: boolean; deletedReason?: string };

export function createFileService(options: { now: () => string }) {
  const files = new Map<string, FileRecord>();
  return {
    confirmUpload(input: Omit<FileRecord, 'deleted'>) { const file = { ...input, deleted: false }; files.set(file.id, file); return file; },
    createDownloadUrl(input: { fileId: string; userId: string; organizationId: string }) {
      const file = files.get(input.fileId);
      if (!file || file.organizationId !== input.organizationId || file.ownerUserId !== input.userId) throw new Error('Download is not allowed.');
      if (file.deleted) throw new Error('File has been deleted.');
      return { url: `private://${file.path}?expires=${encodeURIComponent(options.now())}`, expiresAt: options.now() };
    },
    deleteFile(input: { fileId: string; actorUserId: string; reason: string }) {
      const file = files.get(input.fileId);
      if (!file || file.ownerUserId !== input.actorUserId) throw new Error('Deletion is not allowed.');
      file.deleted = true; file.deletedReason = input.reason;
      return { fileId: file.id, deletedAt: options.now(), reason: input.reason };
    },
  };
}
