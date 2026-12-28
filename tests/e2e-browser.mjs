// Headless Chrome E2E verification (desktop + 390x844 mobile overflow & interactions)
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const chromePath =
  process.env.CHROME_PATH ||
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

if (!fs.existsSync(chromePath)) {
  console.log('Skipping browser E2E: Chrome binary not found at', chromePath);
  process.exit(0);
}

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png'
};

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (u.pathname === '/e2e-frame.html') {
    const w = Number(u.searchParams.get('w') || '390');
    const h = Number(u.searchParams.get('h') || '844');
    const list = u.searchParams.get('list') || 'butterfly,rocket';
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!DOCTYPE html><html><body style="margin:0;padding:0;overflow:hidden;"><iframe id="f" src="/e2e-probe.html?list=${encodeURIComponent(list)}" style="width:${w}px;height:${h}px;border:0;display:block;"></iframe><script>window.addEventListener("message",(e)=>{if(e.data?.type==="e2e")document.title=JSON.stringify(e.data.payload);});</script></body></html>`);
    return;
  }

  if (u.pathname === '/e2e-probe.html') {
    let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    html = html.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '');
    const probe = `<script type="module">
      window.addEventListener("load", () => {
        setTimeout(() => {
          const errs = [];
          window.addEventListener("error", (e) => errs.push(e.message));
          const vw = document.documentElement.clientWidth;
          const docScrollW = document.documentElement.scrollWidth;
          const upperEl = document.getElementById("resultUpper");
          const settingsRect = document.getElementById("settingsBtn").getBoundingClientRect();
          const repeatRect = document.getElementById("repeatBtn").getBoundingClientRect();
          const upperRect = upperEl.getBoundingClientRect();
          const split = document.getElementById("displayArea").classList.contains("has-split");
          const nav = document.getElementById("listProgress").textContent;
          const upper = upperEl.textContent;

          document.getElementById("practiceToggleBtn").click();
          const firstHidden = document.querySelector(".letter-glyph.letter-hidden");
          const hiddenCount = document.querySelectorAll(".letter-glyph.letter-hidden").length;
          const hiddenAria = firstHidden?.getAttribute("aria-label") || "";
          const hiddenTitle = firstHidden?.title || "";
          document.getElementById("revealBtn").click();
          const afterReveal = document.querySelectorAll(".letter-glyph.letter-hidden").length;
          const revealedAria = firstHidden?.getAttribute("aria-label") || "";
          const revealedTitle = firstHidden?.title || "";
          document.getElementById("listNextBtn").click();
          const nextUpper = document.getElementById("resultUpper").textContent;

          const payload = {
            vw, docScrollW,
            settingsRight: Math.round(settingsRect.right),
            repeatRight: Math.round(repeatRect.right),
            upperRight: Math.round(upperRect.right),
            upper, split, nav, hiddenCount, hiddenAria, hiddenTitle, afterReveal, revealedAria, revealedTitle, nextUpper, errs
          };
          if (window.parent !== window) {
            window.parent.postMessage({ type: "e2e", payload }, "*");
          } else {
            document.title = JSON.stringify(payload);
          }
        }, 450);
      });
    </script>`;
    html = html.replace('</body>', probe + '</body>');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
    return;
  }

  const filePath = path.join(root, u.pathname === '/' ? 'index.html' : u.pathname);
  if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    res.writeHead(200, { 'Content-Type': mime[path.extname(filePath)] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  } else {
    res.writeHead(404);
    res.end('Not found');
  }
});

await new Promise((r) => server.listen(0, '127.0.0.1', r));
const { port } = server.address();

async function runProbe(winSize, urlPath) {
  const ud = `/tmp/sns-e2e-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  try {
    const { stdout } = await execFileAsync(
      chromePath,
      [
        '--headless=new',
        '--disable-gpu',
        '--no-sandbox',
        `--user-data-dir=${ud}`,
        `--window-size=${winSize}`,
        '--virtual-time-budget=2500',
        '--dump-dom',
        `http://127.0.0.1:${port}${urlPath}`
      ],
      { timeout: 25000 }
    );
    const m = stdout.match(/<title>([^<]+)<\/title>/);
    assert.ok(m, `Missing E2E probe title output for ${urlPath}`);
    return JSON.parse(m[1].replace(/&quot;/g, '"'));
  } finally {
    fs.rmSync(ud, { recursive: true, force: true });
  }
}

try {
  const [desktop, mobileSplit, mobileLong] = await Promise.all([
    runProbe('1440,900', '/e2e-probe.html?list=butterfly,rocket'),
    runProbe('600,900', '/e2e-frame.html?w=390&h=844&list=butterfly,rocket'),
    runProbe('600,900', '/e2e-frame.html?w=390&h=844&list=hippopotamus,cat')
  ]);

  assert.equal(desktop.vw, 1440);
  assert.equal(mobileSplit.vw, 390);
  assert.equal(mobileLong.vw, 390);

  for (const [label, r] of [['desktop', desktop], ['mobile-split', mobileSplit], ['mobile-long', mobileLong]]) {
    assert.equal(r.errs.length, 0, `${label}: unexpected console errors: ${r.errs}`);
    assert.ok(r.docScrollW <= r.vw, `${label}: horizontal overflow (${r.docScrollW} > ${r.vw})`);
    assert.ok(r.settingsRight <= r.vw, `${label}: settings button clipped (${r.settingsRight} > ${r.vw})`);
    assert.ok(r.repeatRight <= r.vw, `${label}: repeat button clipped (${r.repeatRight} > ${r.vw})`);
    assert.ok(r.upperRight <= r.vw, `${label}: word overflows viewport (${r.upperRight} > ${r.vw})`);
  }

  assert.equal(desktop.upper, 'BUTTERFLY');
  assert.equal(desktop.split, true);
  assert.equal(desktop.nav, '1 / 2');
  assert.equal(desktop.hiddenCount, 18);
  assert.equal(desktop.hiddenAria, 'Reveal letter hint');
  assert.equal(desktop.hiddenTitle, 'Click for a letter hint');
  assert.equal(desktop.afterReveal, 0);
  assert.equal(desktop.revealedAria, 'Hear letter B');
  assert.equal(desktop.revealedTitle, 'Hear "B"');
  assert.equal(desktop.nextUpper, 'ROCKET');

  assert.equal(mobileSplit.upper, 'BUTTERFLY');
  assert.equal(mobileSplit.split, true);
  assert.equal(mobileLong.upper, 'HIPPOPOTAMUS');

  console.log('Browser E2E passed (desktop 1440x900 + mobile 390x844 split & long word, zero overflow).');
} finally {
  server.close();
}
