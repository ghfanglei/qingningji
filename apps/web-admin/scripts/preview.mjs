import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const apiOrigin = process.env.QINGNING_API_ORIGIN || 'https://cloud1-d9gk91ogm6d9095ed-1254362335.ap-shanghai.app.tcloudbase.com';
const port = Number(process.env.PORT || 4173);
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

createServer(async (request, response) => {
  const pathname = new URL(request.url || '/', 'http://localhost').pathname;
  if (pathname === '/api' || pathname.startsWith('/api/')) {
    try {
      const target = new URL(request.url || '/api', apiOrigin);
      const headers = { ...request.headers };
      delete headers.host;
      delete headers.connection;
      const upstream = await fetch(target, {
        method: request.method,
        headers,
        body: request.method === 'GET' || request.method === 'HEAD' ? undefined : request,
        duplex: 'half',
      });
      const responseHeaders = Object.fromEntries(upstream.headers);
      delete responseHeaders['content-encoding'];
      delete responseHeaders['content-length'];
      const cookies = upstream.headers.getSetCookie().map((value) => value.replace(/;\s*Secure(?=;|$)/gi, ''));
      if (cookies.length) responseHeaders['set-cookie'] = cookies;
      response.writeHead(upstream.status, responseHeaders);
      response.end(Buffer.from(await upstream.arrayBuffer()));
    } catch (error) {
      console.error('青柠集预览代理连接失败：', error);
      response.writeHead(502, { 'content-type': 'application/json; charset=utf-8' });
      response.end(JSON.stringify({ error: '服务暂时无法连接，请稍后重试。' }));
    }
    return;
  }
  const file = resolve(root, `.${decodeURIComponent(pathname === '/' ? '/index.html' : pathname)}`);
  if (!file.startsWith(root + sep)) {
    response.writeHead(403); response.end(); return;
  }
  try {
    const content = await readFile(file);
    response.writeHead(200, { 'content-type': mime[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    response.end(content);
  } catch {
    response.writeHead(404); response.end();
  }
}).listen(port, '127.0.0.1', () => {
  process.stdout.write(`青柠集预览：http://127.0.0.1:${port}/ → ${apiOrigin}/api\n`);
});
