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

export async function printSingleWorksheet(word, iconUrl) {
  document.body.classList.remove('print-mode-list');
  updateSinglePrintWorksheet(word, iconUrl);

  if (iconUrl && printArtImg) {
    if (!printArtImg.complete || printArtImg.naturalWidth === 0) {
      await new Promise((resolve) => {
        const done = () => {
          clearTimeout(timer);
          printArtImg.removeEventListener('load', done);
          printArtImg.removeEventListener('error', done);
          resolve();
        };
        const timer = setTimeout(done, 1500);
        printArtImg.addEventListener('load', done, { once: true });
        printArtImg.addEventListener('error', done, { once: true });
        if (printArtImg.complete && printArtImg.naturalWidth > 0) done();
      });
    }
    if (typeof printArtImg.decode === 'function') {
      await Promise.race([
        printArtImg.decode().catch(() => {}),
        new Promise((resolve) => setTimeout(resolve, 400))
      ]);
    }
  }
  window.print();
}

export function printWeeklyListWorksheet(words) {
  if (!Array.isArray(words) || words.length === 0 || !printListRows) return;
  if (printListDate) printListDate.textContent = formatPrintDate();
  printListRows.innerHTML = '';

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
    guide.appendChild(trace);

    row.appendChild(num);
    row.appendChild(thumbSlot);
    row.appendChild(col);
    row.appendChild(guide);
    frag.appendChild(row);
  });

  printListRows.appendChild(frag);
  document.body.classList.add('print-mode-list');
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
