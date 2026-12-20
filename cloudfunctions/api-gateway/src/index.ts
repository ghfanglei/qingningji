import { signInternalAuth } from '@qingning/shared';
import { createApiGateway, type GatewayRequest, type GatewayResponse } from './router';

export * from './router';

interface HttpTriggerEvent {
  httpMethod?: string;
  path?: string;
  headers?: Record<string, string | undefined>;
  body?: string;
  isBase64Encoded?: boolean;
  route?: string;
  payload?: Record<string, unknown>;
}

const CORS_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function parseGatewayRequest(event: HttpTriggerEvent): GatewayRequest {
  if (typeof event.httpMethod === 'string') {
    let parsedBody: Record<string, unknown> = {};
    if (event.body) {
      const raw = event.isBase64Encoded
        ? Buffer.from(event.body, 'base64').toString('utf8')
        : event.body;
      parsedBody = JSON.parse(raw) as Record<string, unknown>;
    }
    return {
      route: String(parsedBody.route ?? ''),
      payload: (parsedBody.payload as Record<string, unknown> | undefined) ?? {},
      headers: event.headers ?? {},
    };
  }

  return {
    route: String(event.route ?? ''),
    payload: event.payload ?? {},
    headers: event.headers ?? {},
  };
}

function formatResponse(isHttp: boolean, result: GatewayResponse) {
  if (!isHttp) {
    return result;
  }
  return {
    isBase64Encoded: false,
    statusCode: result.statusCode,
    headers: CORS_HEADERS,
    body: JSON.stringify(result),
  };
}

export async function main(event: HttpTriggerEvent = {}) {
  const isHttp = typeof event.httpMethod === 'string';
  if (isHttp && event.httpMethod?.toUpperCase() === 'OPTIONS') {
    return {
      isBase64Encoded: false,
      statusCode: 204,
      headers: CORS_HEADERS,
      body: '',
    };
  }

  if (isHttp && event.httpMethod?.toUpperCase() === 'GET') {
    return formatResponse(true, {
      statusCode: 200,
      ok: true,
      data: { service: 'api-gateway', timestamp: Date.now() },
    });
  }

  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const cloud = require('wx-server-sdk');
  cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

  const gateway = createApiGateway({
    async authenticateBearer(token) {
      const res = await cloud.callFunction({
        name: 'svc-core',
        data: {
          action: 'auth.web.authenticate',
          payload: { sessionToken: token },
          _internalAuth: signInternalAuth('auth.web.authenticate', ''),
        },
      });
      const result = res.result as
        | { ok?: boolean; data?: { userId: string; expiresAt: number }; message?: string }
        | undefined;
      if (!result || result.ok === false || !result.data?.userId) {
        throw new Error(result?.message ?? 'Invalid or expired web session');
      }
      return result.data;
    },
    async dispatch(targetService, ctx, req) {
      const res = await cloud.callFunction({
        name: targetService,
        data: {
          action: req.route,
          payload: req.payload ?? {},
          _internalAuth: signInternalAuth(req.route, ctx.userId),
        },
      });
      return res.result;
    },
  });

  try {
    const gatewayReq = parseGatewayRequest(event);
    const result = await gateway(gatewayReq);
    return formatResponse(isHttp, result);
  } catch (err) {
    const errObj = err as { statusCode?: number; code?: string; message?: string };
    const statusCode =
      typeof errObj.statusCode === 'number' && errObj.statusCode >= 400
        ? errObj.statusCode
        : 400;
    return formatResponse(isHttp, {
      statusCode,
      ok: false,
      error: {
        code: errObj.code ?? 'GATEWAY_ERROR',
        message: errObj.message ?? 'Gateway request failed',
      },
    });
  }
}
