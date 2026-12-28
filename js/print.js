// Lazy Printable Coloring, Handwriting & Illustrated Weekly Spelling List Controller

import { getSyllables } from './syllables.js';
import { peekCachedMedia } from './media.js';

const printArtFrame = document.getElementById('printArtFrame');
const printArtImg = document.getElementById('printArtImg');
const printUpper = document.getElementById('printUpper');
const printLower = document.getElementById('printLower');
const printSyllables = document.getElementById('printSyllables');
const printTraceUpper = document.getElementById('printTraceUpper');
const printTraceLower = document.getElementById('printTraceLower');
const printDate = document.getElementById('printDate');
const printListDate = document.getElementById('printListDate');
const printListRows = document.getElementById('printListRows');

function formatPrintDate() {
  return new Date().toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });
}

export function updateSinglePrintWorksheet(word, iconUrl) {
  if (!printUpper || !printLower) return;
  const clean = word && word.toUpperCase() !== 'NO' ? word : '';
  const len = Math.max(1, clean.length);
  const tracePx = len <= 9 ? 60 : Math.max(24, Math.round(540 / len));
  document.documentElement.style.setProperty('--print-trace-size', `${tracePx}px`);

  printUpper.textContent = clean.toUpperCase();
  printLower.textContent = clean.toLowerCase();
  if (printSyllables) printSyllables.textContent = clean ? getSyllables(clean) : '';
  if (printTraceUpper) printTraceUpper.textContent = clean.toUpperCase();
  if (printTraceLower) printTraceLower.textContent = clean.toLowerCase();
  if (printDate) printDate.textContent = formatPrintDate();

  if (printArtFrame && printArtImg) {
    if (iconUrl) {
      if (printArtImg.getAttribute('src') !== iconUrl) {
        printArtImg.src = iconUrl;
      }
      printArtImg.alt = clean ? `Coloring picture for ${clean}` : '';
      printArtFrame.classList.remove('empty');
    } else {
      printArtImg.removeAttribute('src');
      printArtImg.alt = '';
      printArtFrame.classList.add('empty');
    }
  }
}

async function waitForImageReady(img, loadTimeoutMs = 1500, decodeTimeoutMs = 400) {
  if (!img) return;
  if (!img.complete || img.naturalWidth === 0) {
    await new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        img.removeEventListener('load', done);
        img.removeEventListener('error', done);
        resolve();
      };
      const timer = setTimeout(done, loadTimeoutMs);
      img.addEventListener('load', done, { once: true });
      img.addEventListener('error', done, { once: true });
      if (img.complete && img.naturalWidth > 0) done();
    });
  }
  if (typeof img.decode === 'function') {
    await Promise.race([
      img.decode().catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, decodeTimeoutMs))
    ]);
  }
}

export async function printSingleWorksheet(word, iconUrl) {
  document.body.classList.remove('print-mode-list');
  updateSinglePrintWorksheet(word, iconUrl);

  if (iconUrl && printArtImg) {
    await waitForImageReady(printArtImg);
  }
  window.print();
}

export async function printWeeklyListWorksheet(words) {
  if (!Array.isArray(words) || words.length === 0 || !printListRows) return;
  if (printListDate) printListDate.textContent = formatPrintDate();
  printListRows.innerHTML = '';

  const pendingThumbs = [];
  const frag = document.createDocumentFragment();
  words.forEach((word, i) => {
    const row = document.createElement('div');
    row.className = 'print-list-item';

    const num = document.createElement('span');
    num.className = 'print-list-num';
    num.textContent = `${i + 1}.`;

    const thumbSlot = document.createElement('div');
    thumbSlot.className = 'print-list-thumb-slot';
    const media = peekCachedMedia(word);
    if (media?.iconUrl) {
      const thumb = document.createElement('img');
      thumb.className = 'print-list-thumb';
      thumb.src = media.iconUrl;
      thumb.alt = '';
      thumbSlot.appendChild(thumb);
      pendingThumbs.push(thumb);
    }

    const col = document.createElement('div');
    col.className = 'print-list-word-col';

    const wordEl = document.createElement('div');
    wordEl.className = 'print-list-word';
    wordEl.textContent = word;

    const meta = document.createElement('div');
    meta.className = 'print-list-meta';
    meta.textContent = getSyllables(word);

    col.appendChild(wordEl);
    col.appendChild(meta);

    const guide = document.createElement('div');
    guide.className = 'print-list-guide';
    const trace = document.createElement('span');
    trace.className = 'print-list-trace';
    trace.textContent = word.toLowerCase();
    if (word.length > 12) {
      trace.style.fontSize = `${Math.max(16, Math.floor(380 / word.length))}px`;
    }
    guide.appendChild(trace);

    row.appendChild(num);
    row.appendChild(thumbSlot);
    row.appendChild(col);
    row.appendChild(guide);
    frag.appendChild(row);
  });

  printListRows.appendChild(frag);
  document.body.classList.add('print-mode-list');
  if (pendingThumbs.length > 0) {
    await Promise.all(pendingThumbs.map((img) => waitForImageReady(img, 1200, 300)));
  }
  window.print();
}

export function bindPrintLifecycle(getCurrentState) {
  window.addEventListener('beforeprint', () => {
    if (!document.body.classList.contains('print-mode-list')) {
      const { word, iconUrl } = getCurrentState();
      updateSinglePrintWorksheet(word, iconUrl);
    }
  });
  window.addEventListener('afterprint', () => {
    document.body.classList.remove('print-mode-list');
  });
}
