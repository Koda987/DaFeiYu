/**
 * 跨域嵌入模拟:
 *   http://127.0.0.1:8931  → pet-widget/dist(带 ACAO:*,模拟 jsDelivr 的行为)
 *   http://localhost:8930  → 本目录的测试页(普通第三方网站,不带任何 CORS 头;
 *                            与 8931 端口/主机名互为不同源,连 localhost≠127.0.0.1 的
 *                            源判定也顺带用上)
 * 用法:node test/server.mjs
 */
import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const pkgRoot = join(here, '..');   // 包根为 CDN 根,/dist/… 路径与 jsDelivr 的 npm 包寻址一致
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp',
  '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
};

const serve = (root, cors) => createServer((req, res) => {
  /* CORS 预检:带 Authorization/JSON 头的 POST 会先发 OPTIONS,必须照样带 ACAO 放行 */
  if (req.method === 'OPTIONS') {
    res.writeHead(204, cors ? {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': '*',
    } : {});
    res.end(); return;
  }
  /* mock LLM 端点:OpenAI 形状,回复带表演标记(【开心】/<点头>),验证 parseBeats/playBeats 全链路 */
  if (req.method === 'POST' && req.url === '/chat/completions') {
    let body = '';
    req.on('data', c => { body += c; });
    req.on('end', () => {
      const headers = { 'Content-Type': 'application/json; charset=utf-8' };
      if (cors) headers['Access-Control-Allow-Origin'] = '*';
      let sys = '';
      try { sys = JSON.parse(body).messages?.[0]?.content || ''; } catch {}
      const reply = sys.includes('猫娘')
        ? '【开心】喵~我是哈基米,这只页面的猫娘。<点头>很高兴见到你!'
        : '【开心】你好呀!我是泡泡,这只页面的小鲸鱼女仆。<点头>很高兴见到你!';
      res.writeHead(200, headers);
      res.end(JSON.stringify({ choices: [{ message: { content: reply } }] }));
    });
    return;
  }
  const urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let file = join(root, urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, ''));
  if (!file.startsWith(root) || !existsSync(file) || statSync(file).isDirectory()) {
    res.writeHead(404, cors ? { 'Access-Control-Allow-Origin': '*' } : {});
    res.end('404'); return;
  }
  const headers = { 'Content-Type': MIME[extname(file).toLowerCase()] || 'application/octet-stream' };
  if (cors) { headers['Access-Control-Allow-Origin'] = '*'; headers['Cache-Control'] = 'no-store'; }
  res.writeHead(200, headers);
  res.end(readFileSync(file));
});

serve(pkgRoot, true).listen(8931, '127.0.0.1', () => console.log('CDN 模拟(ACAO:*): http://127.0.0.1:8931'));
serve(here, false).listen(8930, '127.0.0.1', () => console.log('第三方页模拟: http://localhost:8930'));
