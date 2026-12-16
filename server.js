const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const PORT = 8765;
const DEFAULT_API_BASE = 'https://myteam.mail.ru/bot/v1';

function isValidApiBase(rawBase) {
  if (!rawBase) return false;
  try {
    const parsed = new URL(rawBase);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch (_) {
    return false;
  }
}

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const parsedReqUrl = new URL(req.url, `http://localhost:${PORT}`);

  if (parsedReqUrl.pathname.startsWith('/api/')) {
    const apiMethod = parsedReqUrl.pathname.slice('/api/'.length).replace(/^\/+/, '');
    const customApiBase = parsedReqUrl.searchParams.get('_apiBase');
    const apiBase = isValidApiBase(customApiBase)
      ? customApiBase.replace(/\/+$/, '')
      : DEFAULT_API_BASE;

    const forwardParams = new URLSearchParams(parsedReqUrl.searchParams);
    forwardParams.delete('_apiBase');

    const queryString = forwardParams.toString();
    const targetUrl = `${apiBase}/${apiMethod}${queryString ? '?' + queryString : ''}`;

    const client = targetUrl.startsWith('https://') ? https : http;

    const apiReq = client.get(targetUrl, (apiRes) => {
      let data = '';
      apiRes.on('data', (chunk) => {
        data += chunk;
      });
      apiRes.on('end', () => {
        res.writeHead(apiRes.statusCode || 200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Access-Control-Allow-Origin': '*'
        });
        res.end(data);
      });
    });

    apiReq.setTimeout(35000, () => {
      apiReq.destroy(new Error('Превышено время ожидания ответа от API (35s)'));
    });

    apiReq.on('error', (err) => {
      res.writeHead(500, {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*'
      });
      res.end(JSON.stringify({ ok: false, description: err.message }));
    });

    return;
  }

  const reqPath = parsedReqUrl.pathname === '/' ? '/vkteams-bot-panel.html' : parsedReqUrl.pathname;
  const safePath = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, '');
  const filePath = path.join(__dirname, safePath);

  if (!filePath.startsWith(__dirname)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Доступ запрещён');
    return;
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Файл не найден: ' + safePath);
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const mimeTypes = {
      '.html': 'text/html; charset=utf-8',
      '.js': 'application/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.json': 'application/json; charset=utf-8'
    };

    res.writeHead(200, { 'Content-Type': mimeTypes[ext] || 'text/plain; charset=utf-8' });
    res.end(data);
  });
});

server.listen(PORT, () => {
  console.log('========================================');
  console.log('  Прокси запущен!');
  console.log('  Открой в браузере:');
  console.log(`  http://localhost:${PORT}/vkteams-bot-panel.html`);
  console.log('========================================');
});