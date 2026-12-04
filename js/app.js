// Speak N Spell — Main Application Controller

import { getSyllables, checkIsProfane, parseSpellingList } from './syllables.js';
import { PICTURE_CATALOG, peekCachedMedia, resolveWordMedia } from './media.js';
import { SpeechEngine, SPEEDS } from './speech-engine.js';
import { renderMascotSvg } from './mascot.js';

// Primary Stage DOM
const srAnnouncer = document.getElementById('srAnnouncer');
const displayArea = document.getElementById('displayArea');
const upperEl = document.getElementById('resultUpper');
const lowerEl = document.getElementById('resultLower');
const syllablesEl = document.getElementById('syllablesDisplay');
const metaSep = document.getElementById('metaSep');
const lookupLink = document.getElementById('lookupLink');
const lookupLabel = document.getElementById('lookupLabel');
const pictureContainer = document.getElementById('pictureContainer');
const wordImage = document.getElementById('wordImage');
const pictureCaption = document.getElementById('pictureCaption');

// Voice & Footer DOM
const voiceCompanion = document.getElementById('voiceCompanion');
const bottomLeft = document.getElementById('bottomLeft');
const speechToggle = document.getElementById('speechToggle');
const promptText = document.getElementById('promptText');
const heardHint = document.getElementById('heardHint');
const voiceMeter = document.getElementById('voiceMeter');
const voiceBars = voiceMeter ? Array.from(voiceMeter.querySelectorAll('span')) : [];
const infoEl = document.getElementById('info');
const offlineBadge = document.getElementById('offlineBadge');
const recentTray = document.getElementById('recentTray');

// Top Bar Buttons
const picturesBtn = document.getElementById('picturesBtn');
const listNav = document.getElementById('listNav');
const listPrevBtn = document.getElementById('listPrevBtn');
const listProgress = document.getElementById('listProgress');
const listNextBtn = document.getElementById('listNextBtn');
const listExitBtn = document.getElementById('listExitBtn');
const revealBtn = document.getElementById('revealBtn');
const repeatBtn = document.getElementById('repeatBtn');
const settingsBtn = document.getElementById('settingsBtn');

// Dialogs & Settings Controls
const pictureDialog = document.getElementById('pictureDialog');
const closePicturesBtn = document.getElementById('closePicturesBtn');
const pictureTabs = document.getElementById('pictureTabs');
const pictureGrid = document.getElementById('pictureGrid');

const settingsDialog = document.getElementById('settingsDialog');
const closeSettingsBtn = document.getElementById('closeSettingsBtn');
const speedGroup = document.getElementById('speedGroup');
const phonicsGroup = document.getElementById('phonicsGroup');
const voiceSelect = document.getElementById('voiceSelect');
const themeGroup = document.getElementById('themeGroup');
const practiceToggleBtn = document.getElementById('practiceToggleBtn');
const practiceStateBadge = document.getElementById('practiceStateBadge');
const printSheetBtn = document.getElementById('printSheetBtn');
const fullscreenToggleBtn = document.getElementById('fullscreenToggleBtn');
const fullscreenActionLabel = document.getElementById('fullscreenActionLabel');
const fullscreenStateBadge = document.getElementById('fullscreenStateBadge');
const clearRecentBtn = document.getElementById('clearRecentBtn');
const recentCountBadge = document.getElementById('recentCountBadge');
const spellingListInput = document.getElementById('spellingListInput');
const startListBtn = document.getElementById('startListBtn');
const clearListBtn = document.getElementById('clearListBtn');
const engineStatusText = document.getElementById('engineStatusText');

// Whisper Loading Overlay & Print Worksheet
const loadingOverlay = document.getElementById('loadingOverlay');
const loadingMascot = document.getElementById('loadingMascot');
const loadingStatus = document.getElementById('loadingStatus');
const progressBar = document.getElementById('progressBar');
const startMicBtn = document.getElementById('startMicBtn');

const printArtFrame = document.getElementById('printArtFrame');
const printArtImg = document.getElementById('printArtImg');
const printUpper = document.getElementById('printUpper');
const printLower = document.getElementById('printLower');
const printSyllables = document.getElementById('printSyllables');
const printTraceUpper = document.getElementById('printTraceUpper');
const printTraceLower = document.getElementById('printTraceLower');
const printDate = document.getElementById('printDate');

// State
const MAX_RECENT_WORDS = 8;
let currentWord = 'wonderful';
let currentDestinationUrl = 'https://en.wikipedia.org/wiki/Wonderful';
let currentIconUrl = null;
let currentSpeedIndex = 1; // Normal (0.92)
let isPhonicsMode = false;
let isPracticeHidden = false;
let themePreference = 'light';
let preferredVoiceURI = '';
let activePictureCategory = PICTURE_CATALOG[0]?.category || 'Fruit';
let hasSpelledAny = false;
let recentWords = [];
let spellingList = [];
let spellingListIndex = -1;

let spellingMatchSeq = 0;
let activeMediaController = null;
let resetMascotTimer = null;
let flashClearTimer = null;
let resizeRafId = null;
let wakeLockSentinel = null;

const textMeasureCanvas = document.createElement('canvas');

function announceSR(text) {
  if (!srAnnouncer || !text) return;
  srAnnouncer.textContent = '';
  requestAnimationFrame(() => {
    srAnnouncer.textContent = text;
  });
}

// --- Mascot & Prompt Status ---
function setMascotState(state, message, { isError = false, heard = '' } = {}) {
  clearTimeout(resetMascotTimer);

  if (speechToggle) {
    speechToggle.innerHTML = renderMascotSvg(state);
    if (state === 'listening') {
      speechToggle.title = 'Speech mode on — click or press M to mute';
      speechToggle.setAttribute('aria-label', 'Speech mode on');
      speechToggle.setAttribute('aria-pressed', 'true');
    } else if (state === 'muted') {
      speechToggle.title = 'Speech mode off — click or press M to listen';
      speechToggle.setAttribute('aria-label', 'Speech mode off');
      speechToggle.setAttribute('aria-pressed', 'false');
    } else {
      speechToggle.title = isError
        ? 'Speech mode on — click or press M to mute'
        : 'Did not match command — say Spell followed by a word';
      speechToggle.setAttribute(
        'aria-label',
        isError ? 'Speech mode on' : 'Did not match spelling command'
      );
      speechToggle.setAttribute('aria-pressed', String(speechEngine?.isEnabled ?? true));
    }
  }

  if (voiceMeter) {
    voiceMeter.classList.toggle('muted', state === 'muted');
  }

  if (promptText) {
    promptText.classList.toggle('status-error', isError);
    if (message) {
      promptText.textContent = message;
    } else if (state === 'listening') {
      promptText.textContent = isPracticeHidden
        ? 'Practice mode — click any blank for a hint'
        : 'Say "Spell ______"';
    } else if (state === 'muted') {
      promptText.textContent = 'Microphone muted — click the monkey to listen';
    } else {
      promptText.textContent = 'Say "Spell [word]" — for example, "Spell dog"';
    }
  }

  if (heardHint) {
    if (heard) {
      const clipped = heard.length > 42 ? `${heard.slice(0, 42)}…` : heard;
      heardHint.textContent = `Heard "${clipped}"`;
    } else if (state === 'listening' || state === 'muted') {
      heardHint.textContent = '';
    }
  }

  if (state === 'retry') {
    resetMascotTimer = setTimeout(() => {
      if (speechEngine.isEnabled && !speechEngine.isSpeaking) {
        setMascotState('listening');
      }
    }, 3200);
  }
}

function updateVoiceMeter(level) {
  if (!voiceBars.length) return;
  const clamped = Math.max(0, Math.min(1, level));
  const weights = [0.65, 1.0, 0.75];
  for (let i = 0; i < voiceBars.length; i++) {
    const scale = clamped > 0.05 ? +(0.25 + clamped * weights[i] * 0.75).toFixed(3) : 0.25;
    voiceBars[i].style.transform = `scaleY(${scale})`;
    voiceBars[i].style.opacity = clamped > 0.05 ? '0.95' : '0.35';
  }
}

function updateOnlineStatus() {
  if (offlineBadge) offlineBadge.hidden = navigator.onLine !== false;
  updateEngineStatusUI();
}

// --- Typography & Responsive Sizing ---
function resizeElementText(element, targetWidth, isMobileSplit) {
  if (!element) return;
  const text = element.textContent || '';
  if (!text) return;

  const ctx = textMeasureCanvas.getContext('2d');
  const style = window.getComputedStyle(element);
  const baseFontSize = 100;
  const fontWeight = style.fontWeight || (element === upperEl ? '600' : '400');
  const fontFamily = style.fontFamily || 'Open Sans, sans-serif';
  ctx.font = `${fontWeight} ${baseFontSize}px ${fontFamily}`;

  const measuredWidth = ctx.measureText(text).width || 1;
  const vh = window.innerHeight || 800;
  const maxFontHeight = isMobileSplit ? vh * 0.14 : (hasSpelledAny ? vh * 0.21 : vh * 0.19);
  let newFontSize = Math.min((targetWidth / measuredWidth) * baseFontSize, maxFontHeight);
  newFontSize = Math.max(24, newFontSize);
  element.style.fontSize = `${newFontSize}px`;

  const actualWidth = element.scrollWidth;
  if (actualWidth > targetWidth && actualWidth > 0) {
    element.style.fontSize = `${Math.max(20, newFontSize * (targetWidth / actualWidth))}px`;
  }
}

function resizeAll() {
  const vw = document.documentElement.clientWidth || window.innerWidth;
  const isSplit = displayArea.classList.contains('has-split');
  const isMobile = vw <= 768;
  const horizontalPad = isMobile ? 32 : 64;
  const maxStage = Math.min(vw, 1440) - horizontalPad;
  const targetWidth = isSplit && !isMobile ? Math.max(220, maxStage * 0.63) : Math.max(200, maxStage);

  resizeElementText(upperEl, targetWidth, isMobile && isSplit);
  resizeElementText(lowerEl, targetWidth, isMobile && isSplit);
}

function scheduleResize() {
  if (resizeRafId) cancelAnimationFrame(resizeRafId);
  resizeRafId = requestAnimationFrame(() => {
    resizeRafId = null;
    resizeAll();
  });
}

// --- Practice Mode (Cover & Check Active Recall) ---
function setPracticeHidden(hidden, { speakOnReveal = false } = {}) {
  isPracticeHidden = Boolean(hidden);
  document.body.classList.toggle('practice-hidden', isPracticeHidden);

  document.querySelectorAll('.letter-glyph').forEach((el) => {
    el.classList.toggle('letter-hidden', isPracticeHidden);
    el.classList.remove('letter-peeked');
  });

  if (revealBtn) {
    revealBtn.hidden = !isPracticeHidden;
  }
  if (practiceToggleBtn && practiceStateBadge) {
    practiceToggleBtn.setAttribute('aria-pressed', String(isPracticeHidden));
    practiceStateBadge.textContent = isPracticeHidden ? 'On' : 'Off';
  }

  if (isPracticeHidden) {
    speechEngine.cancelSpeech({ resumeListening: true });
    if (promptText) promptText.textContent = 'Practice mode — click any blank for a hint';
    announceSR(
      `Practice mode on. ${currentWord.replace(/[^A-Za-z0-9]/g, '').length} hidden letters. Select any slot for a hint.`
    );
  } else {
    if (speechEngine.isEnabled) setMascotState('listening');
    else setMascotState('muted');
    if (speakOnReveal && currentWord && currentWord.toUpperCase() !== 'NO') {
      handleRepeat();
    }
  }

  scheduleResize();
}

function togglePracticeMode() {
  if (!currentWord || currentWord.toUpperCase() === 'NO') return;
  const nextHidden = !isPracticeHidden;
  setPracticeHidden(nextHidden, { speakOnReveal: !nextHidden });
}

// --- Interactive Letter Rendering & Sync Highlighting ---
function clearLetterHighlights() {
  clearTimeout(flashClearTimer);
  document.querySelectorAll('.letter-glyph.highlighted-letter').forEach((el) => {
    el.classList.remove('highlighted-letter');
  });
}

function highlightLetterAtIndex(idx) {
  clearTimeout(flashClearTimer);
  document.querySelectorAll('.letter-glyph.highlighted-letter').forEach((el) => {
    el.classList.remove('highlighted-letter');
  });
  if (idx < 0) return;
  document.querySelectorAll(`.letter-glyph[data-char-idx="${idx}"]`).forEach((el) => {
    el.classList.add('highlighted-letter');
  });
}

function flashAllLetters(token) {
  clearTimeout(flashClearTimer);
  document.querySelectorAll('.letter-glyph').forEach((el) => {
    el.classList.add('highlighted-letter');
  });
  flashClearTimer = setTimeout(() => {
    if (speechEngine.isTokenCurrent(token)) {
      clearLetterHighlights();
    }
  }, 550);
}

function onLetterTap(ch, idx) {
  const sel = window.getSelection ? window.getSelection().toString() : '';
  if (sel.length > 0) return;

  if (isPracticeHidden) {
    document.querySelectorAll(`.letter-glyph[data-char-idx="${idx}"]`).forEach((el) => {
      el.classList.add('letter-peeked');
    });
    const remainingHidden = document.querySelectorAll('#resultUpper .letter-glyph.letter-hidden:not(.letter-peeked)');
    if (remainingHidden.length === 0) {
      setPracticeHidden(false, { speakOnReveal: false });
    }
  }

  speechEngine.speakSingleLetter(ch, idx, {
    rate: getSpeechRate(),
    phonicsMode: isPhonicsMode
  });
}

function createLetterLine(container, chars, rawChars) {
  container.innerHTML = '';
  let charIdx = 0;

  for (let i = 0; i < rawChars.length; i++) {
    const raw = rawChars[i];
    const displayChar = chars[i];

    if (raw === ' ') {
      const spaceSpan = document.createElement('span');
      spaceSpan.className = 'letter-space';
      spaceSpan.textContent = ' ';
      container.appendChild(spaceSpan);
      continue;
    }

    const isAlpha = /[A-Za-z0-9]/.test(raw);
    const span = document.createElement('span');
    span.textContent = displayChar;

    if (isAlpha) {
      const thisIdx = charIdx++;
      span.className = 'letter-glyph';
      span.dataset.charIdx = String(thisIdx);
      span.setAttribute('role', 'button');
      span.setAttribute('tabindex', '0');
      span.setAttribute('aria-label', `Hear letter ${raw.toUpperCase()}`);
      span.title = `Hear "${raw.toUpperCase()}"`;
      span.addEventListener('click', () => onLetterTap(raw, thisIdx));
      span.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onLetterTap(raw, thisIdx);
        }
      });
    }

    container.appendChild(span);
  }
}

function renderWordLetters(word) {
  clearLetterHighlights();
  const rawChars = word.split('');
  createLetterLine(upperEl, word.toUpperCase().split(''), rawChars);
  createLetterLine(lowerEl, word.toLowerCase().split(''), rawChars);
}

function updateSyllablesUI(word) {
  if (!syllablesEl) return;
  if (!word || word.toUpperCase() === 'NO') {
    syllablesEl.textContent = '';
    syllablesEl.hidden = true;
    if (metaSep) metaSep.hidden = true;
    return;
  }
  const text = getSyllables(word);
  syllablesEl.textContent = text;
  syllablesEl.hidden = !text;
  if (metaSep) metaSep.hidden = !(text && currentDestinationUrl);
}

function updateReferenceUI(url, serviceName, word) {
  currentDestinationUrl = url || '';
  const tooltip = word && serviceName ? `Open "${word}" on ${serviceName}` : '';

  if (pictureContainer) {
    pictureContainer.title = tooltip;
    pictureContainer.setAttribute('aria-label', tooltip);
  }
  if (lookupLink && lookupLabel) {
    if (currentDestinationUrl) {
      lookupLink.href = currentDestinationUrl;
      lookupLabel.textContent = serviceName || 'Lookup';
      lookupLink.title = tooltip;
      lookupLink.hidden = false;
    } else {
      lookupLink.hidden = true;
    }
  }
  if (metaSep) {
    metaSep.hidden = !(syllablesEl?.textContent && currentDestinationUrl);
  }
}

function setDisplayMode(hasIcon, imageUrl, { word = '', isLineArt = true } = {}) {
  const nextUrl = hasIcon && imageUrl ? imageUrl : null;
  currentIconUrl = nextUrl;

  if (nextUrl) {
    if (wordImage.getAttribute('src') !== nextUrl) {
      wordImage.src = nextUrl;
    }
    wordImage.alt = word ? `Illustration for ${word}` : '';
    wordImage.classList.toggle('is-line-art', Boolean(isLineArt));
    wordImage.hidden = false;
    if (pictureCaption) {
      pictureCaption.textContent = isLineArt ? 'Draw & color' : 'Reference';
    }
    displayArea.classList.remove('no-split');
    displayArea.classList.add('has-split');
  } else {
    wordImage.removeAttribute('src');
    wordImage.alt = '';
    wordImage.classList.remove('is-line-art');
    wordImage.hidden = true;
    displayArea.classList.remove('has-split');
    displayArea.classList.add('no-split');
  }

  updatePrintWorksheet(word || currentWord, nextUrl);
  scheduleResize();
}

wordImage?.addEventListener('error', () => {
  const failedSrc = wordImage.getAttribute('src');
  if (!failedSrc || failedSrc !== currentIconUrl) return;
  setDisplayMode(false);
});

// --- Printable Coloring & Handwriting Worksheet ---
function updatePrintWorksheet(word, iconUrl) {
  if (!printUpper || !printLower) return;
  const clean = word && word.toUpperCase() !== 'NO' ? word : '';
  const len = Math.max(1, clean.length);
  const tracePx = len <= 9 ? 60 : Math.max(24, Math.round(540 / len));
  document.documentElement.style.setProperty('--print-trace-size', `${tracePx}px`);

  printUpper.textContent = clean.toUpperCase();
  printLower.textContent = clean.toLowerCase();
  if (printSyllables) {
    printSyllables.textContent = clean ? getSyllables(clean) : '';
  }
  if (printTraceUpper) {
    printTraceUpper.textContent = clean.toUpperCase();
  }
  if (printTraceLower) {
    printTraceLower.textContent = clean.toLowerCase();
  }
  if (printDate) {
    printDate.textContent = new Date().toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  }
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

async function printCurrentWorksheet() {
  if (currentIconUrl && printArtImg) {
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
        if (printArtImg.complete && printArtImg.naturalWidth > 0) {
          done();
        }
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

// --- Modal Dialog Helpers & Light-Dismiss Fallback ---
function openModal(dialogEl) {
  if (!dialogEl) return;
  if (typeof dialogEl.showModal === 'function') {
    if (!dialogEl.open) dialogEl.showModal();
  } else {
    dialogEl.setAttribute('open', '');
  }
}

function closeModal(dialogEl) {
  if (!dialogEl) return;
  if (typeof dialogEl.close === 'function' && dialogEl.open) {
    dialogEl.close();
  } else {
    dialogEl.removeAttribute('open');
  }
}

function attachLightDismissFallback() {
  if (typeof HTMLDialogElement === 'undefined' || 'closedBy' in HTMLDialogElement.prototype) {
    return;
  }
  const isOutside = (e, dialog) => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (e) => {
      pressedOutside = isOutside(e, dialog);
    });
    dialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && isOutside(e, dialog)) dialog.close();
    });
  }
}

// --- Picture & Coloring Shelf Dialog ---
function renderPictureDialog({ focusActiveTab = false } = {}) {
  if (!pictureTabs || !pictureGrid) return;

  pictureTabs.innerHTML = '';
  PICTURE_CATALOG.forEach((group, idx) => {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.role = 'tab';
    const isActive = group.category === activePictureCategory;
    tab.className = `dialog-tab${isActive ? ' active' : ''}`;
    tab.setAttribute('aria-selected', String(isActive));
    tab.tabIndex = isActive ? 0 : -1;
    tab.textContent = group.category;
    tab.addEventListener('click', () => {
      activePictureCategory = group.category;
      renderPictureDialog();
    });
    tab.addEventListener('keydown', (e) => {
      let nextIdx = -1;
      if (e.key === 'ArrowRight') nextIdx = (idx + 1) % PICTURE_CATALOG.length;
      else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + PICTURE_CATALOG.length) % PICTURE_CATALOG.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = PICTURE_CATALOG.length - 1;
      if (nextIdx >= 0) {
        e.preventDefault();
        activePictureCategory = PICTURE_CATALOG[nextIdx].category;
        renderPictureDialog({ focusActiveTab: true });
      }
    });
    pictureTabs.appendChild(tab);
  });

  if (focusActiveTab) {
    pictureTabs.querySelector('.dialog-tab.active')?.focus();
  }

  const currentGroup =
    PICTURE_CATALOG.find((g) => g.category === activePictureCategory) || PICTURE_CATALOG[0];
  pictureGrid.classList.toggle('cols-3', currentGroup.items.length === 6);
  pictureGrid.innerHTML = '';

  for (const item of currentGroup.items) {
    const card = document.createElement('div');
    card.className = 'picture-card';

    const selectBtn = document.createElement('button');
    selectBtn.type = 'button';
    selectBtn.className = 'picture-card-select';
    selectBtn.setAttribute('aria-label', `Spell ${item.word}`);

    const img = document.createElement('img');
    img.src = item.url;
    img.alt = '';
    img.loading = 'lazy';

    const label = document.createElement('span');
    label.className = 'picture-card-word';
    label.textContent = item.word;

    selectBtn.appendChild(img);
    selectBtn.appendChild(label);
    selectBtn.addEventListener('click', () => {
      closeModal(pictureDialog);
      handleWordSelected(item.word, { fromCatalog: true, presetIconUrl: item.url });
    });

    const printAction = document.createElement('button');
    printAction.type = 'button';
    printAction.className = 'picture-card-print';
    printAction.title = `Print coloring sheet for ${item.word}`;
    printAction.setAttribute('aria-label', `Print coloring sheet for ${item.word}`);
    printAction.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect width="12" height="8" x="6" y="14"/></svg>';

    printAction.addEventListener('click', () => {
      closeModal(pictureDialog);
      handleWordSelected(item.word, { fromCatalog: true, presetIconUrl: item.url, autoPrint: true });
    });

    card.appendChild(selectBtn);
    card.appendChild(printAction);
    pictureGrid.appendChild(card);
  }
}

function openPictureDialog() {
  renderPictureDialog();
  openModal(pictureDialog);
}

// --- Recent Words Session Tray ---
function loadRecentWords() {
  try {
    const saved = sessionStorage.getItem('speak_recent_words');
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        recentWords = parsed.filter((w) => typeof w === 'string' && w.trim()).slice(0, MAX_RECENT_WORDS);
      }
    }
  } catch {}
  renderRecentTray();
}

function recordRecentWord(word) {
  const clean = word.trim();
  if (!clean || clean.toUpperCase() === 'NO') return;
  recentWords = [clean, ...recentWords.filter((w) => w.toLowerCase() !== clean.toLowerCase())].slice(
    0,
    MAX_RECENT_WORDS
  );
  try {
    sessionStorage.setItem('speak_recent_words', JSON.stringify(recentWords));
  } catch {}
  renderRecentTray();
}

function clearRecentWords() {
  recentWords = [];
  try {
    sessionStorage.removeItem('speak_recent_words');
  } catch {}
  renderRecentTray();
}

function renderRecentTray() {
  if (recentCountBadge) recentCountBadge.textContent = String(recentWords.length);
  if (clearRecentBtn) clearRecentBtn.disabled = recentWords.length === 0;

  if (!recentTray) return;
  recentTray.innerHTML = '';

  if (recentWords.length === 0) {
    recentTray.classList.remove('has-items');
    return;
  }

  recentTray.classList.add('has-items');
  const label = document.createElement('span');
  label.className = 'recent-label';
  label.textContent = 'Recent';
  recentTray.appendChild(label);

  for (const w of recentWords) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'recent-chip';
    if (w.toLowerCase() === currentWord.toLowerCase()) {
      btn.classList.add('active');
    }
    btn.textContent = w.toLowerCase();
    btn.title = `Spell "${w}" again`;
    btn.addEventListener('click', () => {
      handleWordSelected(w, { fromRecent: true });
    });
    recentTray.appendChild(btn);
  }
}

function dockBrandHeader() {
  if (hasSpelledAny) return;
  hasSpelledAny = true;
  document.body.classList.add('has-spelled');
  if (voiceCompanion && bottomLeft && voiceCompanion.parentElement !== bottomLeft) {
    bottomLeft.prepend(voiceCompanion);
  }
  scheduleResize();
}

// --- Settings & Preferences (All Behind Gear Dialog) ---
function getSpeechRate() {
  return SPEEDS[currentSpeedIndex].rate;
}

function syncRadioGroup(groupEl, isMatch) {
  if (!groupEl) return;
  groupEl.querySelectorAll('.seg-btn').forEach((btn) => {
    const checked = isMatch(btn);
    btn.setAttribute('aria-checked', String(checked));
    btn.tabIndex = checked ? 0 : -1;
  });
}

function wireRadioGroup(groupEl, onSelect) {
  if (!groupEl) return;
  groupEl.addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (btn) onSelect(btn);
  });
  groupEl.addEventListener('keydown', (e) => {
    if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(e.key)) return;
    const buttons = Array.from(groupEl.querySelectorAll('.seg-btn'));
    const cur = buttons.indexOf(document.activeElement);
    if (cur === -1 || buttons.length === 0) return;
    e.preventDefault();
    const delta = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
    const nextBtn = buttons[(cur + delta + buttons.length) % buttons.length];
    onSelect(nextBtn);
    nextBtn.focus();
  });
}

function applyTheme(choice) {
  themePreference = ['light', 'dark', 'system'].includes(choice) ? choice : 'light';
  if (themePreference === 'system') {
    document.documentElement.removeAttribute('data-theme');
  } else {
    document.documentElement.setAttribute('data-theme', themePreference);
  }
  syncRadioGroup(themeGroup, (btn) => btn.dataset.themeChoice === themePreference);
}

function setSpeedById(speedId) {
  const idx = SPEEDS.findIndex((s) => s.id === speedId);
  if (idx === -1) return;
  currentSpeedIndex = idx;
  try {
    localStorage.setItem('speak_speed', SPEEDS[idx].id);
  } catch {}
  updateSpeedUI();
}

function cycleSpeed() {
  const next = SPEEDS[(currentSpeedIndex + 1) % SPEEDS.length];
  setSpeedById(next.id);
}

function updateSpeedUI() {
  const activeId = SPEEDS[currentSpeedIndex].id;
  syncRadioGroup(speedGroup, (btn) => btn.dataset.speed === activeId);
}

function setPhonicsMode(enabled) {
  isPhonicsMode = Boolean(enabled);
  try {
    localStorage.setItem('speak_phonics', String(isPhonicsMode));
  } catch {}
  updatePhonicsUI();
}

function togglePhonics() {
  setPhonicsMode(!isPhonicsMode);
}

function updatePhonicsUI() {
  syncRadioGroup(phonicsGroup, (btn) => (btn.dataset.phonics === 'true') === isPhonicsMode);
}

function populateVoiceSelect(voices) {
  if (!voiceSelect) return;
  voiceSelect.innerHTML = '<option value="">Automatic (clear voice)</option>';
  for (const v of voices) {
    const opt = document.createElement('option');
    opt.value = v.voiceURI;
    const tag = v.localService === false ? 'Online' : 'Device';
    opt.textContent = `${v.name} (${tag})`;
    if (preferredVoiceURI && (v.voiceURI === preferredVoiceURI || v.name === preferredVoiceURI)) {
      opt.selected = true;
    }
    voiceSelect.appendChild(opt);
  }
}

function updateEngineStatusUI() {
  if (!engineStatusText) return;
  const mode = speechEngine?.useWhisper ? 'Offline Whisper speech engine' : 'Browser speech recognition';
  const net = navigator.onLine === false ? ' · Offline' : '';
  engineStatusText.textContent = `${mode}${net}`;
}

function initPreferences() {
  try {
    const savedSpeed = localStorage.getItem('speak_speed');
    if (savedSpeed) {
      const idx = SPEEDS.findIndex((s) => s.id === savedSpeed);
      if (idx !== -1) currentSpeedIndex = idx;
    }
    isPhonicsMode = localStorage.getItem('speak_phonics') === 'true';
    preferredVoiceURI = localStorage.getItem('speak_voice_uri') || '';
    themePreference = localStorage.getItem('speak_theme') || 'light';
  } catch {}
  speechEngine.setPreferredVoice(preferredVoiceURI);
  applyTheme(themePreference);
  updateSpeedUI();
  updatePhonicsUI();
  populateVoiceSelect(speechEngine.getAvailableEnglishVoices());
}

function openSettingsDialog() {
  updateFullscreenUI();
  updateEngineStatusUI();
  populateVoiceSelect(speechEngine.getAvailableEnglishVoices());
  if (spellingListInput && spellingList.length > 0 && !spellingListInput.value.trim()) {
    spellingListInput.value = spellingList.join('\n');
  }
  openModal(settingsDialog);
}

// --- Weekly Spelling List Mode ---
function updateListNavUI() {
  if (!listNav || !listProgress) return;
  const active = spellingList.length > 0 && spellingListIndex >= 0;
  listNav.hidden = !active;
  if (active) {
    listProgress.textContent = `${spellingListIndex + 1} / ${spellingList.length}`;
  }
}

function loadSavedSpellingList() {
  try {
    const saved = localStorage.getItem('speak_word_list');
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        spellingList = parsed.filter((w) => typeof w === 'string' && w.trim()).slice(0, 30);
        if (spellingListInput && spellingList.length > 0) {
          spellingListInput.value = spellingList.join('\n');
        }
      }
    }
  } catch {}
  updateListNavUI();
}

function startSpellingList(rawText) {
  const parsed = parseSpellingList(rawText);
  if (parsed.length === 0) return;
  spellingList = parsed;
  spellingListIndex = 0;
  try {
    localStorage.setItem('speak_word_list', JSON.stringify(spellingList));
  } catch {}
  updateListNavUI();
  closeModal(settingsDialog);
  handleWordSelected(spellingList[0], { fromCatalog: true });
}

function stepSpellingList(delta) {
  if (spellingList.length === 0 || spellingListIndex < 0) return;
  spellingListIndex = (spellingListIndex + delta + spellingList.length) % spellingList.length;
  updateListNavUI();
  handleWordSelected(spellingList[spellingListIndex], { fromCatalog: true });
}

function exitSpellingList() {
  spellingListIndex = -1;
  updateListNavUI();
}

function clearSpellingList() {
  spellingList = [];
  spellingListIndex = -1;
  if (spellingListInput) spellingListInput.value = '';
  try {
    localStorage.removeItem('speak_word_list');
  } catch {}
  updateListNavUI();
}

// --- Core Word Flow ---
async function handleWordSelected(
  rawWord,
  { fromRecent = false, fromCatalog = false, presetIconUrl = null, autoPrint = false } = {}
) {
  const myMatchSeq = ++spellingMatchSeq;
  if (activeMediaController) activeMediaController.abort();
  activeMediaController = new AbortController();
  const { signal } = activeMediaController;

  const lockToken = speechEngine.acquireLock();

  try {
    const word = String(rawWord || '').trim();
    if (!word) {
      speechEngine.releaseLock(lockToken);
      return;
    }

    if (!fromRecent && !fromCatalog) {
      const isBad = await checkIsProfane(word, signal);
      if (myMatchSeq !== spellingMatchSeq) {
        speechEngine.releaseLock(lockToken);
        return;
      }

      if (isBad) {
        if (isPracticeHidden) setPracticeHidden(false);
        currentWord = 'NO';
        setDisplayMode(false);
        upperEl.textContent = 'NO';
        lowerEl.textContent = 'no';
        clearLetterHighlights();
        updateSyllablesUI('');
        updateReferenceUI('', '', '');
        updatePrintWorksheet('', null);
        scheduleResize();
        setMascotState('retry', "Let's pick a different word", { isError: true });
        speechEngine.speakMessage("Let's pick a different word.", getSpeechRate(), lockToken);
        return;
      }
    }

    if (isPracticeHidden) setPracticeHidden(false);

    currentWord = word;
    dockBrandHeader();
    renderWordLetters(word);
    updateSyllablesUI(word);
    recordRecentWord(word);
    if (speechEngine.isEnabled) {
      setMascotState('listening');
    }
    announceSR(`Spelling ${word}: ${word.toLowerCase().split('').join(' ')}`);

    const cached = presetIconUrl
      ? { iconUrl: presetIconUrl, isLineArt: true, referenceUrl: '', serviceName: '' }
      : peekCachedMedia(word);
    const fallbackRefUrl = `https://en.wikipedia.org/wiki/${encodeURIComponent(word.trim().replace(/\s+/g, '_'))}`;

    if (cached && cached.iconUrl) {
      setDisplayMode(true, cached.iconUrl, { word, isLineArt: cached.isLineArt });
      updateReferenceUI(
        cached.referenceUrl || fallbackRefUrl,
        cached.serviceName || 'Wikipedia',
        word
      );
    } else {
      setDisplayMode(false, null, { word });
      updateReferenceUI(fallbackRefUrl, 'Wikipedia', word);
    }

    scheduleResize();

    resolveWordMedia(word, signal).then((media) => {
      if (!media || myMatchSeq !== spellingMatchSeq) return;
      updateReferenceUI(media.referenceUrl, media.serviceName, word);
      const finalIcon = presetIconUrl || media.iconUrl;
      const finalLineArt = presetIconUrl ? true : media.isLineArt;
      setDisplayMode(Boolean(finalIcon), finalIcon, { word, isLineArt: finalLineArt });
    });

    if (autoPrint) {
      speechEngine.releaseLock(lockToken);
      await printCurrentWorksheet();
      return;
    }

    speechEngine.playEarcon(fromRecent ? 'repeat' : 'match');
    setTimeout(() => {
      if (myMatchSeq !== spellingMatchSeq || !speechEngine.isTokenCurrent(lockToken)) return;
      speechEngine.speakWord(word, {
        rate: getSpeechRate(),
        phonicsMode: isPhonicsMode,
        token: lockToken
      });
    }, 180);
  } catch (err) {
    console.warn('handleWordSelected error:', err);
    speechEngine.releaseLock(lockToken);
  }
}

function handleRepeat() {
  if (!currentWord || currentWord.toUpperCase() === 'NO') return;
  const lockToken = speechEngine.acquireLock();
  speechEngine.playEarcon('repeat');
  setTimeout(() => {
    if (!speechEngine.isTokenCurrent(lockToken)) return;
    speechEngine.speakWord(currentWord, {
      rate: getSpeechRate(),
      phonicsMode: isPhonicsMode,
      token: lockToken
    });
  }, 160);
}

// --- Wake Lock & Fullscreen ---
async function requestWakeLock() {
  if (document.visibilityState !== 'visible') return;
  if ('wakeLock' in navigator && typeof navigator.wakeLock?.request === 'function') {
    try {
      if (wakeLockSentinel && !wakeLockSentinel.released) return;
      wakeLockSentinel = await navigator.wakeLock.request('screen');
      wakeLockSentinel.addEventListener('release', () => {
        wakeLockSentinel = null;
      });
    } catch {}
  }
}

function isFullscreenActive() {
  return Boolean(
    document.fullscreenElement ||
      document.webkitFullscreenElement ||
      document.mozFullScreenElement ||
      document.msFullscreenElement
  );
}

async function toggleFullscreen() {
  try {
    if (!isFullscreenActive()) {
      const el = document.documentElement;
      if (el.requestFullscreen) await el.requestFullscreen();
      else if (el.webkitRequestFullscreen) await el.webkitRequestFullscreen();
      else if (el.mozRequestFullScreen) await el.mozRequestFullScreen();
      requestWakeLock();
    } else {
      if (document.exitFullscreen) await document.exitFullscreen();
      else if (document.webkitExitFullscreen) await document.webkitExitFullscreen();
      else if (document.mozCancelFullScreen) await document.mozCancelFullScreen();
    }
  } catch {}
  updateFullscreenUI();
}

function updateFullscreenUI() {
  if (!fullscreenToggleBtn) return;
  const inFull = isFullscreenActive();
  fullscreenToggleBtn.setAttribute('aria-pressed', String(inFull));
  if (fullscreenActionLabel) fullscreenActionLabel.textContent = inFull ? 'Exit full screen' : 'Full screen';
  if (fullscreenStateBadge) fullscreenStateBadge.textContent = inFull ? 'On' : 'Off';
}

function checkFullscreenSupport() {
  if (!fullscreenToggleBtn) return;
  const el = document.documentElement;
  const supported = Boolean(el.requestFullscreen || el.webkitRequestFullscreen || el.mozRequestFullScreen);
  fullscreenToggleBtn.hidden = !supported;
}

// --- Speech Engine Wiring ---
const speechEngine = new SpeechEngine({
  onListeningState: () => {
    infoEl.textContent = '';
    setMascotState('listening');
  },
  onAudioLevel: (level) => updateVoiceMeter(level),
  onHighlightLetter: (idx) => highlightLetterAtIndex(idx),
  onFlashAll: (token) => flashAllLetters(token),
  onClearHighlights: () => clearLetterHighlights(),
  onVoicesChanged: (voices) => populateVoiceSelect(voices),
  onWordMatched: (word) => {
    closeModal(pictureDialog);
    closeModal(settingsDialog);
    handleWordSelected(word);
  },
  onUnmatchedSpeech: (transcript) => {
    setMascotState('retry', '', { heard: transcript });
  },
  onMicBlocked: () => {
    setMascotState('muted');
    infoEl.textContent = 'Microphone access blocked — allow access in browser settings and click the monkey';
  },
  onWhisperProgress: (pct, text) => {
    if (loadingOverlay) loadingOverlay.style.display = 'flex';
    if (progressBar) progressBar.style.transform = `scaleX(${Math.max(0, Math.min(1, pct / 100))})`;
    if (loadingStatus) loadingStatus.textContent = text;
    updateEngineStatusUI();
  },
  onWhisperReady: () => {
    if (progressBar) progressBar.style.transform = 'scaleX(1)';
    if (loadingStatus) loadingStatus.textContent = 'Speech engine ready';
    if (startMicBtn) startMicBtn.style.display = 'inline-flex';
    updateEngineStatusUI();
    setTimeout(() => {
      if (loadingOverlay && loadingOverlay.style.display !== 'none') {
        loadingOverlay.style.display = 'none';
        speechEngine.startWhisperMic();
      }
    }, 700);
  },
  onWhisperError: () => {
    if (loadingOverlay) loadingOverlay.style.display = 'none';
    setMascotState('muted', 'Speech engine unavailable — click the monkey to retry', { isError: true });
    infoEl.textContent = 'Could not load offline speech engine — check your connection and retry';
  }
});

// --- Event Listeners ---
picturesBtn?.addEventListener('click', openPictureDialog);
closePicturesBtn?.addEventListener('click', () => closeModal(pictureDialog));

settingsBtn?.addEventListener('click', openSettingsDialog);
closeSettingsBtn?.addEventListener('click', () => closeModal(settingsDialog));

revealBtn?.addEventListener('click', () => setPracticeHidden(false, { speakOnReveal: true }));
repeatBtn?.addEventListener('click', handleRepeat);

wireRadioGroup(speedGroup, (btn) => setSpeedById(btn.dataset.speed));
wireRadioGroup(phonicsGroup, (btn) => setPhonicsMode(btn.dataset.phonics === 'true'));
wireRadioGroup(themeGroup, (btn) => {
  applyTheme(btn.dataset.themeChoice);
  try {
    localStorage.setItem('speak_theme', themePreference);
  } catch {}
});

voiceSelect?.addEventListener('change', () => {
  preferredVoiceURI = voiceSelect.value || '';
  speechEngine.setPreferredVoice(preferredVoiceURI);
  try {
    if (preferredVoiceURI) localStorage.setItem('speak_voice_uri', preferredVoiceURI);
    else localStorage.removeItem('speak_voice_uri');
  } catch {}
});

practiceToggleBtn?.addEventListener('click', () => {
  closeModal(settingsDialog);
  togglePracticeMode();
});

printSheetBtn?.addEventListener('click', () => {
  closeModal(settingsDialog);
  printCurrentWorksheet();
});

fullscreenToggleBtn?.addEventListener('click', toggleFullscreen);
clearRecentBtn?.addEventListener('click', clearRecentWords);

startListBtn?.addEventListener('click', () => startSpellingList(spellingListInput?.value || ''));
clearListBtn?.addEventListener('click', clearSpellingList);
listPrevBtn?.addEventListener('click', () => stepSpellingList(-1));
listNextBtn?.addEventListener('click', () => stepSpellingList(1));
listExitBtn?.addEventListener('click', exitSpellingList);

syllablesEl?.addEventListener('click', () => {
  const sel = window.getSelection ? window.getSelection().toString() : '';
  if (sel.length > 0 || !currentWord || currentWord.toUpperCase() === 'NO') return;
  speechEngine.speakSlowWord(currentWord);
});
syllablesEl?.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && currentWord && currentWord.toUpperCase() !== 'NO') {
    e.preventDefault();
    speechEngine.speakSlowWord(currentWord);
  }
});

pictureContainer?.addEventListener('click', () => {
  if (currentDestinationUrl) {
    window.open(currentDestinationUrl, '_blank', 'noopener,noreferrer');
  }
});
pictureContainer?.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && currentDestinationUrl) {
    e.preventDefault();
    window.open(currentDestinationUrl, '_blank', 'noopener,noreferrer');
  }
});

speechToggle?.addEventListener('click', () => {
  spellingMatchSeq++;
  if (activeMediaController) activeMediaController.abort();
  const enabled = speechEngine.toggleEnabled();
  if (enabled) {
    infoEl.textContent = '';
    requestWakeLock();
    setMascotState('listening');
  } else {
    setMascotState('muted');
  }
});

startMicBtn?.addEventListener('click', () => {
  if (loadingOverlay) loadingOverlay.style.display = 'none';
  requestWakeLock();
  speechEngine.startWhisperMic();
});

// Keyboard shortcuts (disabled while any modal dialog is open)
document.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (pictureDialog?.open || settingsDialog?.open) return;
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

  const key = e.key.toLowerCase();
  if (
    (e.key === ' ' &&
      tag !== 'BUTTON' &&
      tag !== 'A' &&
      !document.activeElement?.classList.contains('letter-glyph') &&
      document.activeElement !== syllablesEl) ||
    key === 'r'
  ) {
    e.preventDefault();
    handleRepeat();
  } else if (key === 'm') {
    e.preventDefault();
    speechToggle?.click();
  } else if (key === 'p') {
    e.preventDefault();
    togglePhonics();
  } else if (key === 's') {
    e.preventDefault();
    cycleSpeed();
  } else if (key === 'h') {
    e.preventDefault();
    togglePracticeMode();
  } else if (key === 'b') {
    e.preventDefault();
    openPictureDialog();
  } else if (e.key === ',') {
    e.preventDefault();
    openSettingsDialog();
  } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && spellingList.length > 0 && spellingListIndex >= 0) {
    e.preventDefault();
    stepSpellingList(e.key === 'ArrowRight' ? 1 : -1);
  } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && recentWords.length > 1) {
    e.preventDefault();
    const curIdx = recentWords.findIndex((w) => w.toLowerCase() === currentWord.toLowerCase());
    const delta = e.key === 'ArrowRight' ? 1 : -1;
    const nextIdx = curIdx === -1 ? 0 : (curIdx + delta + recentWords.length) % recentWords.length;
    handleWordSelected(recentWords[nextIdx], { fromRecent: true });
  }
});

['fullscreenchange', 'webkitfullscreenchange', 'mozfullscreenchange'].forEach((evt) => {
  document.addEventListener(evt, updateFullscreenUI);
});

window.addEventListener('online', updateOnlineStatus);
window.addEventListener('offline', updateOnlineStatus);

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') requestWakeLock();
});
window.addEventListener('focus', requestWakeLock);
window.addEventListener(
  'pointerdown',
  () => {
    if (!wakeLockSentinel) requestWakeLock();
  },
  { passive: true }
);

window.addEventListener('resize', scheduleResize);
window.addEventListener('orientationchange', scheduleResize);
if (document.fonts?.ready) {
  document.fonts.ready.then(scheduleResize);
}

// --- Bootstrap ---
attachLightDismissFallback();
if (loadingMascot) loadingMascot.innerHTML = renderMascotSvg('listening');
setMascotState('listening');
checkFullscreenSupport();
initPreferences();
updateOnlineStatus();
loadRecentWords();
loadSavedSpellingList();
renderWordLetters(currentWord);
updateSyllablesUI(currentWord);
updateReferenceUI(currentDestinationUrl, 'Wikipedia', currentWord);
updatePrintWorksheet(currentWord, null);
requestWakeLock();
scheduleResize();

resolveWordMedia(currentWord).then((media) => {
  if (!media || currentWord !== 'wonderful') return;
  updateReferenceUI(media.referenceUrl, media.serviceName, currentWord);
});

speechEngine.init();
updateEngineStatusUI();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.warn('Service Worker registration failed:', err);
    });
  });
}
