export * from './router';

export async function main(event: Record<string, unknown> = {}) {
  return {
    ok: true,
    service: 'api-gateway',
    timestamp: Date.now(),
    event,
  };
}
