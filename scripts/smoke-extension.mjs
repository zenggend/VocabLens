import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawn } from 'node:child_process';

const root = process.cwd();
const chromeCandidates = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
].filter(Boolean);

function sleep(ms) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}

async function waitFor(condition, options = {}) {
  const timeoutMs = options.timeoutMs ?? 15000;
  const intervalMs = options.intervalMs ?? 200;
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeoutMs) {
    const value = await condition();
    if (value) {
      return value;
    }
    await sleep(intervalMs);
  }

  throw new Error(options.errorMessage || 'Timed out waiting for a condition.');
}

function locateChrome() {
  const found = chromeCandidates.find((candidate) => candidate && existsSync(candidate));
  if (!found) {
    throw new Error('Chrome or Edge executable was not found. Set CHROME_PATH if needed.');
  }
  return found;
}

function serveFixture() {
  const fixturePath = resolve(root, 'test', 'fixtures', 'sample-page.html');
  const html = readFileSync(fixturePath, 'utf8');

  return new Promise((resolvePromise) => {
    const server = createServer((request, response) => {
      if (request.url === '/' || request.url?.startsWith('/sample')) {
        response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        response.end(html);
        return;
      }

      response.writeHead(404);
      response.end('Not found');
    });

    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolvePromise({
        server,
        url: `http://127.0.0.1:${address.port}/sample`
      });
    });
  });
}

class CdpClient {
  constructor(url) {
    this.url = url;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    this.socket = new WebSocket(url);
    this.ready = new Promise((resolvePromise, reject) => {
      this.socket.addEventListener('open', resolvePromise, { once: true });
      this.socket.addEventListener('error', reject, { once: true });
    });

    this.socket.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);

      if (message.id) {
        const pending = this.pending.get(message.id);
        if (!pending) {
          return;
        }

        this.pending.delete(message.id);
        if (message.error) {
          pending.reject(new Error(message.error.message));
          return;
        }

        pending.resolve(message.result);
        return;
      }

      const callbacks = this.listeners.get(message.method) || [];
      for (const callback of callbacks) {
        callback(message.params);
      }
    });
  }

  async send(method, params = {}) {
    await this.ready;
    const id = this.nextId++;
    const payload = JSON.stringify({ id, method, params });

    return await new Promise((resolvePromise, reject) => {
      this.pending.set(id, { resolve: resolvePromise, reject });
      this.socket.send(payload);
    });
  }

  on(method, callback) {
    const listeners = this.listeners.get(method) || [];
    listeners.push(callback);
    this.listeners.set(method, listeners);
  }

  async close() {
    if (this.socket.readyState === WebSocket.OPEN) {
      this.socket.close();
    }
  }
}

async function fetchJson(port, pathname) {
  const response = await fetch(`http://127.0.0.1:${port}${pathname}`);
  if (!response.ok) {
    throw new Error(`DevTools endpoint failed: ${pathname}`);
  }
  return await response.json();
}

async function evaluate(client, expression) {
  const result = await client.send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true
  });

  if (result.exceptionDetails) {
    throw new Error(
      result.result?.description
      || result.exceptionDetails.text
      || 'Runtime evaluation failed.'
    );
  }

  return result.result?.value;
}

async function main() {
  const chromePath = locateChrome();
  const profileRoot = resolve(root, '.tmp', 'smoke-profile');
  rmSync(profileRoot, { recursive: true, force: true });
  mkdirSync(profileRoot, { recursive: true });

  const fixture = await serveFixture();
  let chromeProcess;
  const clients = [];

  try {
    chromeProcess = spawn(chromePath, [
      `--user-data-dir=${profileRoot}`,
      '--remote-debugging-port=0',
      '--start-minimized',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-background-networking',
      '--disable-sync',
      `--disable-extensions-except=${root}`,
      `--load-extension=${root}`,
      'about:blank'
    ], {
      stdio: 'ignore'
    });

    const portFile = await waitFor(() => {
      const filePath = resolve(profileRoot, 'DevToolsActivePort');
      return existsSync(filePath) ? filePath : '';
    }, {
      timeoutMs: 20000,
      errorMessage: 'Chrome did not expose the DevTools port.'
    });

    const [portLine] = readFileSync(portFile, 'utf8').trim().split(/\r?\n/);
    const port = Number(portLine);
    const versionInfo = await fetchJson(port, '/json/version');
    const browserClient = new CdpClient(versionInfo.webSocketDebuggerUrl);
    clients.push(browserClient);

    const extensionTarget = await waitFor(async () => {
      const targets = await fetchJson(port, '/json/list');
      return targets.find((target) => {
        return target.type === 'service_worker' && String(target.url).startsWith('chrome-extension://');
      });
    }, {
      timeoutMs: 15000,
      errorMessage: 'Extension targets were not detected.'
    });

    const extensionMatch = String(extensionTarget.url).match(/^chrome-extension:\/\/([a-z]{32})\//);
    if (!extensionMatch) {
      throw new Error(`Unable to resolve extension id from ${extensionTarget.url}`);
    }

    const extensionId = extensionMatch[1];
    console.log(`Loaded extension: ${extensionId}`);

    const pageTarget = await browserClient.send('Target.createTarget', { url: fixture.url });
    const pageInfo = await waitFor(async () => {
      const targets = await fetchJson(port, '/json/list');
      return targets.find((target) => target.id === pageTarget.targetId && target.webSocketDebuggerUrl);
    }, {
      errorMessage: 'Failed to create the sample page target.'
    });

    const pageClient = new CdpClient(pageInfo.webSocketDebuggerUrl);
    clients.push(pageClient);
    await pageClient.send('Page.enable');
    await pageClient.send('Runtime.enable');

    const helperTarget = await browserClient.send('Target.createTarget', {
      url: `chrome-extension://${extensionId}/src/ui/options/options.html?smoke=ensure-content&url=${encodeURIComponent(fixture.url)}`
    });

    const helperInfo = await waitFor(async () => {
      const targets = await fetchJson(port, '/json/list');
      return targets.find((target) => target.id === helperTarget.targetId && target.webSocketDebuggerUrl);
    }, {
      errorMessage: 'Failed to create the helper extension page.'
    });

    const helperClient = new CdpClient(helperInfo.webSocketDebuggerUrl);
    clients.push(helperClient);
    await helperClient.send('Page.enable');
    await helperClient.send('Runtime.enable');

    const helperState = await waitFor(async () => {
      const state = await evaluate(helperClient, `
        ({
          result: document.body.dataset.smokeResult || '',
          error: document.body.dataset.smokeError || '',
          tabId: document.body.dataset.smokeTabId || ''
        })
      `);
      return state.result ? state : null;
    }, {
      timeoutMs: 12000,
      errorMessage: 'Helper extension page did not report the injection result.'
    });

    if (helperState.result !== 'ok') {
      throw new Error(`Helper page failed to request content injection: ${helperState.error || 'unknown error'}`);
    }

    const injectedTabId = Number(helperState.tabId);

    if (!injectedTabId) {
      throw new Error('Unable to inject content assets into the sample tab.');
    }

    const contentState = await waitFor(async () => {
      const state = await evaluate(pageClient, `
        ({
          bootstrap: document.documentElement.dataset.vocabLensBootstrapInjected || '',
          loaded: document.documentElement.dataset.vocabLensContentLoaded || '',
          error: document.documentElement.dataset.vocabLensContentError || ''
        })
      `);
      return state.loaded || state.bootstrap ? state : null;
    }, {
      timeoutMs: 12000,
      errorMessage: 'Content script did not finish loading on the sample page.'
    });

    if (contentState.loaded !== 'true') {
      throw new Error(
        `Content script failed to load: bootstrap=${contentState.bootstrap || 'none'} loaded=${contentState.loaded || 'none'} error=${contentState.error || 'none'}`
      );
    }

    const selectedText = await evaluate(pageClient, `
      (() => {
        const paragraph = document.getElementById('target').firstChild;
        const range = document.createRange();
        range.setStart(paragraph, 0);
        range.setEnd(paragraph, 7);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: 220, clientY: 180 }));
        return selection.toString();
      })();
    `);

    if (selectedText !== 'Browser') {
      throw new Error(`Unexpected selected text: ${selectedText}`);
    }

    await waitFor(async () => {
      return await evaluate(pageClient, `
        Boolean(document.getElementById('vl-overlay-root') && !document.getElementById('vl-overlay-root').hidden)
      `);
    }, {
      timeoutMs: 12000,
      errorMessage: 'Overlay did not appear on the sample page.'
    });

    await evaluate(pageClient, `
      (() => {
        document.querySelector('[data-vl-action="save"]').click();
        return true;
      })();
    `);

    await sleep(800);

    const popupTarget = await browserClient.send('Target.createTarget', {
      url: `chrome-extension://${extensionId}/src/ui/popup/popup.html`
    });

    const popupInfo = await waitFor(async () => {
      const targets = await fetchJson(port, '/json/list');
      return targets.find((target) => target.id === popupTarget.targetId && target.webSocketDebuggerUrl);
    }, {
      errorMessage: 'Failed to create the popup target.'
    });

    const popupClient = new CdpClient(popupInfo.webSocketDebuggerUrl);
    clients.push(popupClient);
    await popupClient.send('Page.enable');
    await popupClient.send('Runtime.enable');

    await waitFor(async () => {
      const keys = await evaluate(popupClient, `
        Array.from(document.querySelectorAll('.entry-key')).map((element) => element.textContent.trim())
      `);
      return Array.isArray(keys) && keys.includes('Browser');
    }, {
      timeoutMs: 15000,
      errorMessage: 'Saved word was not visible in the popup.'
    });

    console.log('Smoke test passed: overlay save flow reached the popup successfully.');
  } finally {
    for (const client of clients) {
      await client.close().catch(() => undefined);
    }

    fixture.server.close();

    if (chromeProcess && !chromeProcess.killed) {
      chromeProcess.kill('SIGKILL');
    }
  }
}

await main();
