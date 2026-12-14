import { QINGNING_UI_TOKENS } from '@qingning/shared';
import { createCoreApiClient } from './core/api';
import { el, mountChildren } from './core/dom';
import { mountOrgCourseView } from './views/OrgCourseView';

const app = document.querySelector<HTMLElement>('#app');

if (app) {
  app.style.minHeight = '100vh';
  app.style.display = 'flex';
  app.style.flexDirection = 'column';
  app.style.backgroundColor = QINGNING_UI_TOKENS.colors.lightBackground;
  app.style.color = QINGNING_UI_TOKENS.colors.textPrimary;
  app.style.fontFamily = "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";

  const mainContainer = el('main', {
    style: 'flex: 1; padding: 28px 32px; max-width: 1080px; width: 100%; margin: 0 auto; box-sizing: border-box;',
  });

  const header = el(
    'header',
    {
      style: `background: #ffffff; border-bottom: 1px solid ${QINGNING_UI_TOKENS.colors.border}; padding: 16px 32px; display: flex; justify-content: space-between; align-items: center;`,
    },
    [
      el('div', { style: 'display: flex; align-items: center; gap: 12px;' }, [
        el('h1', { style: `margin: 0; font-size: 20px; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen};` }, [
          '青柠集 v2.0 管理后台',
        ]),
        el(
          'span',
          {
            style: `font-size: 12px; padding: 2px 10px; border-radius: 999px; background: ${QINGNING_UI_TOKENS.colors.lightBackground}; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen};`,
          },
          ['组织与课程管理']
        ),
      ]),
      el(
        'button',
        {
          type: 'button',
          'data-action': 'reload-all',
          style: `padding: 7px 14px; border-radius: 6px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; background: #ffffff; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; cursor: pointer; font-size: 13px;`,
        },
        ['刷新数据']
      ),
    ]
  );

  const footer = el(
    'footer',
    {
      style: `padding: 16px 32px; font-size: 12px; color: ${QINGNING_UI_TOKENS.colors.textSecondary}; border-top: 1px solid ${QINGNING_UI_TOKENS.colors.border};`,
    },
    ['© 2026 青柠集 · 长沙飞来石信息科技有限责任公司 / 湘ICP备2025149219号-2']
  );

  mountChildren(app, [header, mainContainer, footer]);

  const api = createCoreApiClient();
  const view = mountOrgCourseView(mainContainer, api);

  header.querySelector('[data-action="reload-all"]')?.addEventListener('click', () => {
    void view.refresh();
  });

  // 仅当存在登录态 Token 时主动拉取真实后端数据，不使用任何演示数据
  if (localStorage.getItem('qingning_session_token')) {
    void view.refresh();
  }
}
