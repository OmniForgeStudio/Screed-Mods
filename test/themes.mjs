import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const MODS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
function locateScreed() {
  if (process.env.SCREED_SOURCE) return path.resolve(process.env.SCREED_SOURCE);
  const parent = path.dirname(MODS);
  for (const entry of fs.readdirSync(parent, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dir = path.join(parent, entry.name);
    const manifest = path.join(dir, 'package.json');
    if (fs.existsSync(manifest) && JSON.parse(fs.readFileSync(manifest, 'utf8')).name === 'screed-desktop') return dir;
  }
  throw new Error('Set SCREED_SOURCE to the Screed source folder.');
}
const ROOT = locateScreed();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const J = JSON.stringify;
const outAt = process.argv.indexOf('--out');
const OUT = outAt > 0 ? process.argv[outAt + 1] : null;
if (OUT) fs.mkdirSync(OUT, { recursive: true });

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'ws-builder-'));
const profile = path.join(work, 'profile');
const proj = path.join(work, 'project');
fs.mkdirSync(proj);
fs.writeFileSync(path.join(proj, 'index.html'), '<html><head></head><body><main>Sample</main></body></html>');
fs.writeFileSync(path.join(proj, 'style.css'), '');

const { readZip } = require('../tools/zip');
for (const id of ['animations', 'themes']) {
  for (const entry of readZip(fs.readFileSync(path.join(MODS, 'dist', id + '.srmod')))) {
    assert.ok(['mod.json','main.js','style.css'].some(file => entry.name === id + '/' + file));
    const dest = path.join(profile, 'mods', entry.name);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, entry.data);
  }
}
const electron = createRequire(path.join(ROOT, 'package.json'))('electron');
const PORT = 9400 + Math.floor(Math.random() * 400);
const app = spawn(electron, ['.', '--disable-gpu', `--user-data-dir=${profile}`, `--remote-debugging-port=${PORT}`], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, LOCALAPPDATA: work } });
let ws, nextId = 1, step = 'start';
const pending = new Map(), problems = [];
const IGNORE = /Electron Security Warning|DevTools|Autofill\.|favicon|net::ERR_ABORTED/i;
function send(method, params = {}) { const id = nextId++; return new Promise(res => { pending.set(id, res); ws.send(J({ id, method, params })); }); }
async function ev(expr) {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'page error');
  return r.result?.result?.value;
}
async function connect() {
  for (let i = 0; i < 80; i++) {
    await sleep(500);
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = list.find(p => p.type === 'page' && p.url.includes('index.html') && !p.url.startsWith('http'));
      if (!page) continue;
      ws = new WebSocket(page.webSocketDebuggerUrl);
      await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
      ws.onmessage = e => {
        const m = JSON.parse(e.data);
        if (m.method === 'Runtime.exceptionThrown') problems.push(`[${step}] uncaught: ${(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).split('\n').slice(0, 3).join(' | ')}`);
        if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
          const t = m.params.args.map(a => a.value ?? a.description ?? '').join(' ');
          if (!IGNORE.test(t)) problems.push(`[${step}] console.error: ${t.slice(0, 300)}`);
        }
        if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error' && !IGNORE.test(m.params.entry.text + (m.params.entry.url || ''))) problems.push(`[${step}] log: ${m.params.entry.text.slice(0, 200)} ${m.params.entry.url || ''}`);
        if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
      };
      await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable');
      for (let k = 0; k < 60; k++) { if (await ev('typeof state !== "undefined" && !!state.editor').catch(() => false)) return; await sleep(500); }
    } catch (e) {}
  }
  throw new Error('Screed did not start');
}
const stop = () => { if (app.exitCode === null) app.kill(); };
process.once('exit', stop);
const timeout = setTimeout(() => { stop(); process.exit(1); }, 120000);
try {
  await connect();
  await ev("localStorage.ws_lang = 'en'; setTimeout(() => location.reload(), 50)");
  ws.close();
  await sleep(1000);
  await connect();
  await ev("document.querySelector('.tour-layer [data-a=skip]')?.click(); document.querySelectorAll('.ws-overlay').forEach(el => el.remove())");
  await ev(`openPathFromOS(${J(proj)})`);

  await ev("window.themeRow = modRuntime.settings.find(s => s.mod === 'themes').items[0]");
  const ids = await ev("themeRow.options.map(pair => pair[0]).filter(id => id !== 'default')");
  assert.equal(ids.length, 10);
  const screenshot = async name => {
    if (!OUT) return;
    await sleep(160);
    const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 80 });
    fs.writeFileSync(path.join(OUT, name + '.jpg'), Buffer.from(r.result.data, 'base64'));
  };
  for (const scheme of ['light','dark']) {
    await ev(`setTheme(${J(scheme)})`);
    for (const id of ids) {
      step = scheme + '-' + id;
      await ev(`themeRow.set(${J(id)}); openSettings('appearance')`);
      assert.equal(await ev('document.documentElement.dataset.wsmTheme'), id);
      await screenshot(step + '-settings');
      await ev("closeSettings(); openReaverTab(); showContextMenu(500,150,[{label:'Preview',fn(){}}])");
      await screenshot(step + '-reaver-menu');
      await ev("document.querySelector('.ctx-menu')?.remove(); chat.sb = {}; chat.me = 'fixture'; showChatTab()");
      await screenshot(step + '-chat');
      await ev('closeChatTab()');
      if (id === 'hacker') assert.match(await ev("getComputedStyle(document.querySelector('.editor-statusbar'), '::before').content"), /root@screed/);
      if (id === 'glassmorphic') {
        await ev('openCommandPalette()');
        assert.match(await ev("getComputedStyle(document.querySelector('.cmd-box')).backdropFilter"), /blur/);
        const colors = await ev("Object.fromEntries(['bg-panel','text-primary','text-secondary','text-dim','accent'].map(key => [key, getComputedStyle(document.documentElement).getPropertyValue('--'+key).trim()]))");
        const channels = hex => hex.match(/\w\w/g).map(channel => parseInt(channel, 16) / 255);
        const luminance = rgb => rgb.reduce((sum, ch, i) => sum + [.2126,.7152,.0722][i] * (ch <= .04045 ? ch / 12.92 : ((ch + .055) / 1.055) ** 2.4), 0);
        for (const back of [0,1]) {
          const bg = luminance(channels(colors['bg-panel']).map(ch => .88 * ch + .12 * back));
          for (const key of ['text-primary','text-secondary','text-dim','accent']) {
            const fg = luminance(channels(colors[key]));
            assert.ok((Math.max(fg,bg) + .05) / (Math.min(fg,bg) + .05) >= 4.5, step + ' ' + key);
          }
        }
        await screenshot(step + '-palette');
        await ev('closeCommandPalette()');
      }
    }
  }
  await ev("window.motionRow = modRuntime.settings.find(s => s.mod === 'animations').items[0]");
  const modes = await ev("motionRow.options.map(pair => pair[0])");
  assert.equal(modes.length, 6);
  await ev("themeRow.set('glassmorphic')");
  for (const mode of [...modes, 'original']) {
    await ev(`motionRow.set(${J(mode)})`);
    assert.equal(await ev("document.documentElement.dataset.wsmMotion || 'original'"), mode);
    assert.equal(await ev("!!document.querySelector('.activity-bar [data-wheel-face]')"), mode === 'studio');
  }
  console.log('Six motion presets and restoring platform motion passed');
  assert.deepEqual(problems, []);
  console.log(ids.length * 2, 'theme and appearance combinations passed');
} finally {
  clearTimeout(timeout);
  ws?.close();
  stop();
  for (let i = 0; i < 30 && app.exitCode === null; i++) await sleep(100);
  fs.rmSync(work, { recursive: true, force: true, maxRetries: 3, retryDelay: 250 });
}
