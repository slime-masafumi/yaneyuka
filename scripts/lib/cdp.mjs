// 画面を実際のブラウザ(Chrome / Edge。画面は出さない)で開いて確かめるための小さな道具。追加のパッケージは使わない。
//   const b = await launch(); const page = await b.page(); await page.goto(url, { width: 1280, height: 800 });
//   const v = await page.eval('document.title'); await b.close();
// ブラウザの場所は環境変数 CHROME_PATH で変えられる。
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CANDIDATES = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium-browser',
  '/usr/bin/chromium',
].filter(Boolean);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function launch() {
  const exe = CANDIDATES.find((p) => fs.existsSync(p));
  if (!exe) throw new Error('Chrome / Edge が見つかりません(CHROME_PATH で場所を渡してください)');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yy-cdp-'));
  const port = 9300 + Math.floor(Math.random() * 400);
  const proc = spawn(exe, [`--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
  let version;
  for (let i = 0; i < 60 && !version; i++) {
    await sleep(250);
    version = await fetch(`http://127.0.0.1:${port}/json/version`).then((r) => r.json()).catch(() => null);
  }
  if (!version) {
    proc.kill();
    throw new Error('ブラウザを起動できませんでした');
  }
  const pages = [];
  return {
    async page() {
      const target = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' }).then((r) => r.json());
      const ws = new WebSocket(target.webSocketDebuggerUrl);
      await new Promise((res, rej) => {
        ws.onopen = res;
        ws.onerror = rej;
      });
      let seq = 0;
      const waiting = new Map();
      const handlers = new Map();
      ws.onmessage = (ev) => {
        const m = JSON.parse(ev.data);
        if (m.id && waiting.has(m.id)) {
          const { res, rej } = waiting.get(m.id);
          waiting.delete(m.id);
          m.error ? rej(new Error(m.error.message)) : res(m.result);
        } else if (m.method) for (const fn of handlers.get(m.method) || []) fn(m.params);
      };
      const send = (method, params = {}) => new Promise((res, rej) => {
        const id = ++seq;
        waiting.set(id, { res, rej });
        ws.send(JSON.stringify({ id, method, params }));
      });
      const once = (method, ms = 30000) => new Promise((res) => {
        const list = handlers.get(method) || handlers.set(method, []).get(method);
        const fn = (p) => {
          list.splice(list.indexOf(fn), 1);
          res(p);
        };
        list.push(fn);
        setTimeout(() => res(null), ms);
      });
      await send('Page.enable');
      await send('Runtime.enable');
      const page = {
        send,
        /** ブラウザの名乗り(User-Agent)を変える。画面なしの Chrome は HeadlessChrome と名乗り、サイトの集計では機械的なアクセスとして除かれる */
        async userAgent(ua) {
          await send("Emulation.setUserAgentOverride", { userAgent: ua });
        },
        /** 窓に焦点がある状態にする(無いと focus / blur の合図が出ない) */
        async focused() {
          await send('Emulation.setFocusEmulationEnabled', { enabled: true });
        },
        /** 通信を切る・つなぐ */
        async offline(on) {
          await send('Network.enable');
          await send('Network.emulateNetworkConditions', { offline: on, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
        },
        /** 新しい文書が読み込まれるたびに、ページのスクリプトより先に走らせる */
        async preload(source) {
          await send('Page.addScriptToEvaluateOnNewDocument', { source });
        },
        /** 要素の真ん中を、実際のマウス操作として押す。button: left / middle / right */
        async click(selector, button = 'left') {
          const p = await page.eval(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null; el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
          if (!p) throw new Error('要素が無い: ' + selector);
          await sleep(150);
          const base = { x: p.x, y: p.y, button, clickCount: 1, buttons: button === 'left' ? 1 : button === 'right' ? 2 : 4 };
          await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y });
          await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...base });
          await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...base, buttons: 0 });
        },
        /** 要素にフォーカスを置いて、キーボードの Enter を押す */
        async enter(selector) {
          await page.eval(`document.querySelector(${JSON.stringify(selector)}).focus()`);
          for (const type of ['rawKeyDown', 'char', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13, text: type === 'char' ? '\r' : undefined });
        },
        /** 画面の大きさを決める。mobile: true でスマホとして振る舞う */
        async size(width, height, mobile = width < 768, scale = 1) {
          await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile });
        },
        /** 開いて、読み込みと組み立てが落ち着くまで待つ */
        async goto(url, { width, height, settle = 1500, scale = 1 } = {}) {
          if (width) await page.size(width, height || 900, width < 768, scale);
          const loaded = once('Page.loadEventFired');
          await send('Page.navigate', { url });
          await loaded;
          await sleep(settle);
        },
        /** ページの中で式を評価して値を返す(await を書ける) */
        async eval(expression) {
          // ページを移っている最中に評価すると「Inspected target navigated or closed」などで失敗する。落ち着くのを待ってやり直す
          let r;
          for (let i = 0; ; i++) {
            try {
              r = await send('Runtime.evaluate', { expression: `(async () => (${expression}))()`, awaitPromise: true, returnByValue: true });
              break;
            } catch (e) {
              if (i >= 8 || !/navigated or closed|Execution context was destroyed|Cannot find context/.test(String(e.message))) throw e;
              await sleep(400);
            }
          }
          if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
          return r.result.value;
        },
        async screenshot(file, { fullPage = false, format = 'png', quality, clip } = {}) {
          const r = await send('Page.captureScreenshot', { format, ...(quality ? { quality } : {}), ...(clip ? { clip: { ...clip, scale: clip.scale || 1 } } : {}), captureBeyondViewport: fullPage || Boolean(clip) });
          fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
        },
        /** 印刷(A4)の PDF。@page の指定を使う */
        async pdf(file) {
          const r = await send('Page.printToPDF', { printBackground: true, preferCSSPageSize: true });
          fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
          return Buffer.from(r.data, 'base64');
        },
        async close() {
          ws.close();
          await fetch(`http://127.0.0.1:${port}/json/close/${target.id}`).catch(() => {});
        },
        sleep,
      };
      pages.push(page);
      return page;
    },
    async close() {
      for (const p of pages) await p.close().catch(() => {});
      proc.kill();
      await sleep(300);
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        /* 使用中で消せなければ、OS の一時フォルダの掃除に任せる */
      }
    },
  };
}
