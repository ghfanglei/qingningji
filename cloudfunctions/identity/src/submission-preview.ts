type Download = (input: { fileID: string }) => Promise<{ fileContent: Buffer }>;

export function fileExtension(fileId: string, name = '') {
  const source = name || decodeURIComponent(fileId.split('?')[0].split('/').pop() ?? '');
  return source.match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase() ?? '';
}

export function previewKind(extension: string): 'document' | 'embedded' | 'unsupported' {
  if (['docx', 'pdf', 'txt'].includes(extension)) return 'document';
  if (['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(extension)) return 'embedded';
  return 'unsupported';
}

export async function extractFileText(fileId: string, extension: string, downloadFile: Download) {
  if (!['docx', 'pdf', 'txt'].includes(extension)) return '';
  const result = await downloadFile({ fileID: fileId });
  const content = result.fileContent;
  if (!Buffer.isBuffer(content) || content.length > 5 * 1024 * 1024) throw new Error('附件内容无法预览。');
  if (extension === 'txt') return content.toString('utf8').slice(0, 60000);
  if (extension === 'docx') {
    const mammothModule = await import('mammoth');
    const mammoth = mammothModule.default ?? mammothModule;
    return (await mammoth.extractRawText({ buffer: content })).value.slice(0, 60000);
  }
  const pdfModule = await import('pdf-parse/lib/pdf-parse.js');
  const pdf = (pdfModule.default ?? pdfModule) as (buffer: Buffer) => Promise<{ text: string }>;
  return (await pdf(content)).text.slice(0, 60000);
}
