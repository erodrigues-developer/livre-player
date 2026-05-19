const path = require('node:path');
const http = require('node:http');
const { app, BrowserWindow, ipcMain, Menu, session } = require('electron');

let streamProxyPort = null;

const browserLikeHeaders = {
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7',
  'Accept-Language': 'en-US,en;q=0.9,pt;q=0.8',
  'Cache-Control': 'no-cache',
  Connection: 'keep-alive',
  Pragma: 'no-cache',
  'Upgrade-Insecure-Requests': '1',
  'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36'
};

function makeProxyUrl(targetUrl) {
  return `http://127.0.0.1:${streamProxyPort}/proxy?url=${encodeURIComponent(targetUrl)}`;
}

function rewriteM3u8(body, baseUrl) {
  return body
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) {
        return line;
      }

      if (trimmed.startsWith('#')) {
        return line.replace(/URI="([^"]+)"/g, (_match, value) => {
          const resolved = new URL(value, baseUrl).toString();
          return `URI="${makeProxyUrl(resolved)}"`;
        });
      }

      const resolved = new URL(trimmed, baseUrl).toString();
      return makeProxyUrl(resolved);
    })
    .join('\n');
}

async function handleProxyRequest(req, res) {
  try {
    const requestUrl = new URL(req.url, `http://${req.headers.host}`);
    const targetUrl = requestUrl.searchParams.get('url');
    if (!targetUrl) {
      res.writeHead(400);
      res.end('Missing url');
      return;
    }

    const headers = { ...browserLikeHeaders };
    if (req.headers.range) {
      headers.Range = req.headers.range;
    }

    console.log('[proxy:request]', targetUrl);
    const upstream = await fetch(targetUrl, { headers });
    const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
    const finalUrl = upstream.url || targetUrl;

    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', '*');
    res.setHeader('Cache-Control', 'no-cache');

    if (!upstream.ok) {
      const body = (await upstream.text()).slice(0, 240);
      console.error('[proxy:error]', upstream.status, targetUrl, body);
      res.writeHead(upstream.status);
      res.end(body);
      return;
    }

    if (contentType.includes('mpegurl') || finalUrl.includes('.m3u8')) {
      const body = await upstream.text();
      const rewritten = rewriteM3u8(body, finalUrl);
      res.writeHead(200, { 'Content-Type': 'application/vnd.apple.mpegurl' });
      res.end(rewritten);
      return;
    }

    const passthroughHeaders = {
      'Content-Type': contentType
    };
    for (const name of ['content-length', 'content-range', 'accept-ranges']) {
      const value = upstream.headers.get(name);
      if (value) {
        passthroughHeaders[name] = value;
      }
    }

    res.writeHead(upstream.status, passthroughHeaders);
    const buffer = Buffer.from(await upstream.arrayBuffer());
    res.end(buffer);
  } catch (error) {
    console.error('[proxy:exception]', error);
    res.writeHead(500);
    res.end(error.message);
  }
}

function startStreamProxy() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      handleProxyRequest(req, res);
    });

    server.listen(0, '127.0.0.1', () => {
      streamProxyPort = server.address().port;
      console.log('[proxy:ready]', `http://127.0.0.1:${streamProxyPort}`);
      resolve();
    });
  });
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 780,
    minWidth: 920,
    minHeight: 640,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  win.maximize();
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  await startStreamProxy();

  session.defaultSession.webRequest.onBeforeSendHeaders((details, callback) => {
    const headers = details.requestHeaders || {};
    headers['User-Agent'] = headers['User-Agent'] || browserLikeHeaders['User-Agent'];
    headers.Accept = headers.Accept || browserLikeHeaders.Accept;
    headers['Accept-Language'] = headers['Accept-Language'] || browserLikeHeaders['Accept-Language'];
    headers['Cache-Control'] = headers['Cache-Control'] || browserLikeHeaders['Cache-Control'];
    headers.Pragma = headers.Pragma || browserLikeHeaders.Pragma;
    headers.Connection = headers.Connection || 'keep-alive';

    callback({ requestHeaders: headers });
  });

  session.defaultSession.webRequest.onCompleted((details) => {
    const url = details.url || '';
    if (url.includes('/live/') || url.includes('.m3u8') || url.includes('.ts')) {
      console.log('[stream:onCompleted]', details.statusCode, details.method, url);
    }
  });

  session.defaultSession.webRequest.onErrorOccurred((details) => {
    const url = details.url || '';
    if (url.includes('/live/') || url.includes('.m3u8') || url.includes('.ts')) {
      console.error('[stream:onErrorOccurred]', details.error, details.method, url);
    }
  });

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

ipcMain.handle('api:fetch-json', async (_event, url) => {
  const response = await fetch(url, {
    headers: browserLikeHeaders
  });

  if (!response.ok) {
    const body = (await response.text()).slice(0, 160).replace(/\s+/g, ' ').trim();
    const suffix = body ? ` - ${body}` : '';
    throw new Error(`Falha na requisição (${response.status})${suffix}`);
  }

  return response.json();
});

ipcMain.handle('api:fetch-json-safe', async (_event, url) => {
  try {
    const response = await fetch(url, {
      headers: browserLikeHeaders
    });
    const body = await response.text();

    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        error: body.slice(0, 160).replace(/\s+/g, ' ').trim()
      };
    }

    try {
      return {
        ok: true,
        status: response.status,
        data: JSON.parse(body)
      };
    } catch {
      return {
        ok: false,
        status: response.status,
        error: 'Resposta não é um JSON válido'
      };
    }
  } catch (error) {
    return {
      ok: false,
      status: 0,
      error: error.message
    };
  }
});

ipcMain.handle('api:proxy-url', (_event, url) => {
  if (!streamProxyPort) {
    throw new Error('Proxy local ainda não está pronto');
  }

  return makeProxyUrl(url);
});
