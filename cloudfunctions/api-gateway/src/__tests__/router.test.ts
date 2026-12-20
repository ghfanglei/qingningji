import { describe, expect, it } from 'vitest';
import { createApiGateway } from '../router';

describe('api-gateway Bearer 鉴权与路由分发', () => {
  const gateway = createApiGateway({
    async authenticateBearer(token: string) {
      if (token === 'valid-token') {
        return { userId: 'user-web-1', expiresAt: 2_000_000_000_000 };
      }
      throw new Error('Web session is invalid or expired.');
    },
    async dispatch(targetService, ctx, req) {
      return { targetService, userId: ctx.userId, authType: ctx.authType, route: req.route };
    },
  });

  it('公开路由免 Bearer 鉴权并分发至 svc-core', async () => {
    const res = await gateway({ route: 'auth.web.start' });
    expect(res.statusCode).toBe(200);
    expect(res.ok).toBe(true);
    expect(res.data).toEqual({
      targetService: 'svc-core',
      userId: '',
      authType: 'anonymous',
      route: 'auth.web.start',
    });
  });

  it('受保护路由缺失 Bearer Token 返回 401', async () => {
    const res = await gateway({ route: 'checkin.session.create' });
    expect(res.statusCode).toBe(401);
    expect(res.ok).toBe(false);
    expect(res.error?.code).toBe('UNAUTHORIZED');
  });

  it('受保护路由携带无效或过期 Bearer Token 返回 401', async () => {
    const res = await gateway({
      route: 'task.item.list',
      headers: { Authorization: 'Bearer expired-token' },
    });
    expect(res.statusCode).toBe(401);
    expect(res.ok).toBe(false);
  });

  it('受保护路由携带有效 Bearer Token 鉴权通过并分发到对应微服务', async () => {
    const res = await gateway({
      route: 'checkin.session.create',
      headers: { authorization: 'Bearer valid-token' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.ok).toBe(true);
    expect(res.data).toEqual({
      targetService: 'svc-checkin',
      userId: 'user-web-1',
      authType: 'web_session',
      route: 'checkin.session.create',
    });
  });

  it('admin.users.create / admin.users.updateStatus 与 task.mine / task.submit / task.studentDashboard 正常路由', async () => {
    const cases: Array<[string, string]> = [
      ['admin.users.create', 'svc-core'],
      ['admin.users.updateStatus', 'svc-core'],
      ['task.mine', 'svc-task'],
      ['task.submit', 'svc-task'],
      ['task.studentDashboard', 'svc-task'],
    ];

    for (const [route, expectedService] of cases) {
      const unauth = await gateway({ route });
      expect(unauth.statusCode).toBe(401);

      const ok = await gateway({
        route,
        headers: { Authorization: 'Bearer valid-token' },
      });
      expect(ok.statusCode).toBe(200);
      expect(ok.data).toEqual({
        targetService: expectedService,
        userId: 'user-web-1',
        authType: 'web_session',
        route,
      });
    }
  });
});
