export type FeedbackTone = 'info' | 'success' | 'error';

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char] || char));

export function feedbackHtml(message: string, tone: FeedbackTone = 'info'): string {
  return `<div class="feedback feedback--${tone}" role="${tone === 'error' ? 'alert' : 'status'}"><span class="feedback-mark" aria-hidden="true"></span><span>${escapeHtml(message)}</span></div>`;
}
