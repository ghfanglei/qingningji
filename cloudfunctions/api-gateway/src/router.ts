export interface GatewayRequest {
  route: string;
  headers?: Record<string, string | undefined>;
  payload?: Record<string, unknown>;
  wxContext?: {
    unionId?: string;
    miniProgramOpenId?: string;
  };
}

export interface GatewayAuthContext {
  userId: string;
  authType: 'web_session' | 'miniprogram' | 'anonymous';
  expiresAt?: number;
}

export interface GatewayResponse {
  statusCode: number;
  ok: boolean;
  data?: unknown;
  error?: {
    code: string;
    message: string;
  };
}

export type RouteDispatcher = (
  ctx: GatewayAuthContext,
  req: GatewayRequest
) => Promise<unknown>;

export interface ApiGatewayOptions {
  authenticateBearer: (token: string) => Promise<{ userId: string; expiresAt: number }>;
  authenticateMiniProgram?: (wxContext: {
    unionId?: string;
    miniProgramOpenId?: string;
  }) => Promise<{ userId: string }>;
  dispatch: (targetService: string, ctx: GatewayAuthContext, req: GatewayRequest) => Promise<unknown>;
  publicRoutes?: ReadonlySet<string>;
}

const DEFAULT_PUBLIC_ROUTES: ReadonlySet<string> = new Set([
  'health',
  'auth.loginByPassword',
  'auth.loginByWechat',
  'auth.bindWechat',
  'auth.qrCreate',
  'auth.qrPoll',
  'auth.web.start',
  'auth.web.poll',
  'auth.miniprogram.login',
  'auth.silentLogin',
]);

export function extractBearerToken(
  headers?: Record<string, string | undefined>
): string | null {
  if (!headers) return null;
  const raw = headers.authorization ?? headers.Authorization;
  if (!raw) return null;
  const match = /^Bearer\s+(.+)$/i.exec(raw.trim());
  return match ? match[1].trim() : null;
}

export function resolveTargetService(route: string): string {
  if (
    route === 'health' ||
    route.startsWith('auth.') ||
    route.startsWith('core.') ||
    route.startsWith('admin.')
  ) {
    return 'svc-core';
  }
  if (route.startsWith('checkin.')) {
    return 'svc-checkin';
  }
  if (route.startsWith('task.')) {
    return 'svc-task';
  }
  if (route.startsWith('agent.')) {
    return 'svc-agent';
  }
  return 'svc-core';
}

export function createApiGateway(options: ApiGatewayOptions) {
  const publicRoutes = options.publicRoutes ?? DEFAULT_PUBLIC_ROUTES;

  return async (req: GatewayRequest): Promise<GatewayResponse> => {
    const route = req.route?.trim();
    if (!route) {
      return {
        statusCode: 400,
        ok: false,
        error: { code: 'BAD_REQUEST', message: 'Route is required' },
      };
    }

    let authCtx: GatewayAuthContext = { userId: '', authType: 'anonymous' };

    if (!publicRoutes.has(route)) {
      const bearer = extractBearerToken(req.headers);
      if (bearer) {
        try {
          const session = await options.authenticateBearer(bearer);
          authCtx = {
            userId: session.userId,
            authType: 'web_session',
            expiresAt: session.expiresAt,
          };
        } catch (err) {
          return {
            statusCode: 401,
            ok: false,
            error: {
              code: 'UNAUTHORIZED',
              message: err instanceof Error ? err.message : 'Invalid bearer token',
            },
          };
        }
      } else if (
        options.authenticateMiniProgram &&
        (req.wxContext?.unionId || req.wxContext?.miniProgramOpenId)
      ) {
        try {
          const mp = await options.authenticateMiniProgram(req.wxContext);
          authCtx = {
            userId: mp.userId,
            authType: 'miniprogram',
          };
        } catch (err) {
          return {
            statusCode: 401,
            ok: false,
            error: {
              code: 'UNAUTHORIZED',
              message: err instanceof Error ? err.message : 'Invalid mini program context',
            },
          };
        }
      } else {
        return {
          statusCode: 401,
          ok: false,
          error: {
            code: 'UNAUTHORIZED',
            message: 'Authorization Bearer token is required',
          },
        };
      }
    }

    const targetService = resolveTargetService(route);
    const data = await options.dispatch(targetService, authCtx, req);

    return {
      statusCode: 200,
      ok: true,
      data,
    };
  };
}
