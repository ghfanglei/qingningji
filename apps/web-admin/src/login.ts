import { legalNotice } from './legal.js';
import { applyButtonHints } from './button-hints.js';
import { AuthRequestError, routeAfterSignIn, waitForWebLoginConfirmation, webSessionFromResponse } from './services/auth.js';
import { renderAccessApp, type AccountIdentity } from './AccessApp.js';
import { renderAccountHome } from './AccountHome.js';

type Challenge = { challengeId: string; verifier: string; expiresAt: string; qrImage: string; qrMode: 'wechat' | 'in-app' };
type Identity = AccountIdentity;

async function post<T>(route: string, body: Record<string, unknown> = {}): Promise<T> {
  const response = await fetch(`/api/auth/${route}`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body), credentials: 'same-origin',
  });
  const value = await response.json();
  if (!response.ok) throw new AuthRequestError(response.status, typeof value?.error === 'string' ? value.error : '服务暂时不可用，请稍后重试。');
  return value as T;
}

export async function startWebApp(root: HTMLDivElement, renderApp: (root: HTMLDivElement) => void) {
  async function enter() {
    const response = await post<Identity>('me');
    const session = webSessionFromResponse(response);
    if (session?.role === 'super_admin' && (location.hash === '#/claim' || location.hash === '#/apply')) location.hash = routeAfterSignIn(session, location.hash);
    if (session && (location.hash === '#/claim' || location.hash === '#/apply' || location.hash === '#/claim-personal')) {
      sessionStorage.setItem('qingning-web-session', JSON.stringify(session));
      renderAccessApp(root, response);
      if (location.hash === '#/apply') root.querySelector<HTMLButtonElement>('#tab-apply')?.click();
      return;
    }
    if (!session) {
      sessionStorage.removeItem('qingning-web-session');
      if (location.hash === '#/claim' || location.hash === '#/apply') {
        renderAccessApp(root, response);
        if (location.hash === '#/apply') root.querySelector<HTMLButtonElement>('#tab-apply')?.click();
      } else {
        if (location.hash !== '#/my') location.hash = '/my';
        renderAccountHome(root, response);
      }
      return;
    }
    sessionStorage.setItem('qingning-web-session', JSON.stringify(session));
    if (!location.hash) location.hash = routeAfterSignIn(session, location.hash);
    renderApp(root);
  }

  try { await enter(); return; } catch { sessionStorage.removeItem('qingning-web-session'); }
  root.innerHTML = `<main class="login-shell"><section class="login-brand"><div class="login-brand-mark"><img src="./assets/logo-qingningji-v1.png" alt=""/><strong>青柠集</strong></div><div class="login-brand-copy"><h1>任务、考勤与提交<br/>一处完成</h1><p>轻松安排工作，清楚掌握进度。</p></div><footer class="login-legal">${legalNotice}</footer></section><section class="login-panel"><div class="login-panel-content"><span class="login-eyebrow">欢迎回来</span><h2>登录青柠集</h2><p id="login-instruction">正在准备登录二维码…</p><div class="login-qr" id="login-qr" aria-live="polite">正在生成二维码…</div><div class="login-status feedback feedback--info" id="login-status" role="status" hidden><span class="feedback-mark" aria-hidden="true"></span><span id="login-status-text"></span></div><button class="secondary" id="refresh-qr" type="button">重新生成二维码</button></div></section></main>`;
  applyButtonHints(root, { '#refresh-qr': '重新生成网页登录二维码；旧二维码随即失效' });
  const qr = root.querySelector<HTMLElement>('#login-qr')!;
  const status = root.querySelector<HTMLElement>('#login-status')!;
  const statusText = root.querySelector<HTMLElement>('#login-status-text')!;
  const instruction = root.querySelector<HTMLElement>('#login-instruction')!;
  const setStatus = (message: string, tone: 'info' | 'success' | 'error' = 'info') => { statusText.textContent = message; status.className = `login-status feedback feedback--${tone}`; status.hidden = !message; status.setAttribute('role', tone === 'error' ? 'alert' : 'status'); };
  let generation = 0;

  async function start() {
    const current = ++generation;
    qr.textContent = '正在生成二维码…';
    instruction.textContent = '正在准备登录二维码…';
    setStatus('');
    let qrReady = false;
    try {
      const challenge = await post<Challenge>('start');
      if (generation !== current) return;
      const image = document.createElement('img');
      image.src = challenge.qrImage;
      image.alt = '青柠集网页登录二维码';
      qr.replaceChildren(image);
      instruction.textContent = challenge.qrMode === 'in-app' ? '在青柠集小程序首页点击「扫码登录网页版」，扫描下方二维码。' : '用微信扫一扫，扫码后在小程序中确认登录。';
      qrReady = true;
      setStatus('二维码 5 分钟内有效');
      const result = await waitForWebLoginConfirmation({
        expiresAt: challenge.expiresAt,
        poll: () => post<{ status: string }>('poll', { challengeId: challenge.challengeId, verifier: challenge.verifier }),
        wait: () => new Promise((resolve) => setTimeout(resolve, 2000)),
        now: Date.now,
        isCurrent: () => generation === current,
        onStatus: (message) => { setStatus(message === '等待小程序确认登录…' ? '二维码 5 分钟内有效' : message); },
      });
      if (result === 'confirmed') {
        setStatus('已确认，正在读取账号信息…', 'success');
        await enter();
        if (generation === current) generation += 1;
      } else if (result === 'expired') setStatus('二维码已过期，请重新生成。', 'error');
    } catch (error) {
      if (generation === current) {
        if (!qrReady) {
          qr.textContent = '暂时无法显示二维码';
          instruction.textContent = '登录码暂时无法生成，请稍后重试。';
        }
        setStatus(qrReady && error instanceof AuthRequestError && error.status < 500 ? error.message : '请点击「重新生成二维码」重试。', 'error');
      }
    }
  }
  root.querySelector<HTMLButtonElement>('#refresh-qr')!.addEventListener('click', () => { void start(); });
  void start();
}
