import assert from 'node:assert/strict';
import test from 'node:test';

import { createFileService } from '../src/index.ts';

test('rejects download requests from users outside the file owner scope', () => {
  const service = createFileService({ now: () => '2026-09-01T09:00:00Z' });
  service.confirmUpload({ id: 'file-1', organizationId: 'org-1', ownerUserId: 'member-1', path: 'private/file-1.pdf' });
  assert.throws(() => service.createDownloadUrl({ fileId: 'file-1', userId: 'member-2', organizationId: 'org-1' }), /not allowed/i);
});

test('rejects downloads after an authorized deletion', () => {
  const service = createFileService({ now: () => '2026-09-01T09:00:00Z' });
  service.confirmUpload({ id: 'file-1', organizationId: 'org-1', ownerUserId: 'member-1', path: 'private/file-1.pdf' });
  service.deleteFile({ fileId: 'file-1', actorUserId: 'member-1', reason: '误传文件' });
  assert.throws(() => service.createDownloadUrl({ fileId: 'file-1', userId: 'member-1', organizationId: 'org-1' }), /deleted/i);
});
