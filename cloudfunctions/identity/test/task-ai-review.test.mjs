import assert from 'node:assert/strict';
import test from 'node:test';
import { createTaskAiReviewer } from '../src/task-ai-review.ts';
import { fileExtension, previewKind, extractFileText } from '../src/submission-preview.ts';

test('AI review uses a configured compatible endpoint and returns only a suggestion', async () => {
  let called;
  const reviewer = createTaskAiReviewer({ endpoint: 'https://model.example/v1/chat/completions', token: 'secret', model: 'chosen-model', fetchImpl: async (url, options) => {
    called = { url: String(url), headers: options.headers, body: JSON.parse(options.body) };
    return { ok: true, json: async () => ({ choices: [{ message: { content: '{"score":86,"feedback":"请补充实验结果分析。","reasoning":"程序正确，分析不足。"}' } }] }) };
  } });
  const suggestion = await reviewer.suggest({ taskName: '实验一', taskDescription: '实现顺序程序', submissionContent: '代码与分析', submissionLink: '', attachmentText: '' });
  assert.equal(called.url, 'https://model.example/v1/chat/completions');
  assert.equal(called.body.model, 'chosen-model');
  assert.equal(suggestion.score, 86);
  assert.match(suggestion.feedback, /补充实验结果/);
});

test('AI review rejects missing configuration and invalid model output', async () => {
  await assert.rejects(() => createTaskAiReviewer({ endpoint: '', token: '', model: '' }).suggest({ taskName: '', taskDescription: '', submissionContent: '', submissionLink: '', attachmentText: '' }), /尚未配置/);
  const reviewer = createTaskAiReviewer({ endpoint: 'https://model.example/v1/chat/completions', token: 'secret', model: 'm', fetchImpl: async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: '{"score":150,"feedback":"很好"}' } }] }) }) });
  await assert.rejects(() => reviewer.suggest({ taskName: '', taskDescription: '', submissionContent: '', submissionLink: '', attachmentText: '' }), /格式不正确/);
});

test('preview detects supported formats and extracts text from authorized bytes', async () => {
  assert.equal(fileExtension('cloud://env/files/abc.docx'), 'docx');
  assert.equal(previewKind('docx'), 'document');
  assert.equal(previewKind('png'), 'embedded');
  assert.equal(previewKind('zip'), 'unsupported');
  const text = await extractFileText('cloud://env/a.txt', 'txt', async () => ({ fileContent: Buffer.from('真实提交文字') }));
  assert.equal(text, '真实提交文字');
});
