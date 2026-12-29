// Speak N Spell — Main Application Controller

import { getSyllables, tokenizePhonics, checkIsProfane, parseSpellingList, STARTER_LISTS } from './syllables.js';
import { PICTURE_CATALOG, peekCachedMedia, resolveWordMedia } from './media.js';
import { SpeechEngine, SPEEDS } from './speech-engine.js';
import { renderMascotSvg } from './mascot.js';
import { printSingleWorksheet, printWeeklyListWorksheet, bindPrintLifecycle } from './print.js';

const $ = (id) => document.getElementById(id);

// Primary Stage & Footer DOM
const srAnnouncer = $('srAnnouncer');
const displayArea = $('displayArea');
const wordContainer = $('wordContainer');
const upperEl = $('resultUpper');
const lowerEl = $('resultLower');
const syllablesEl = $('syllablesDisplay');
const pictureContainer = $('pictureContainer');
const wordImage = $('wordImage');
const voiceCompanion = $('voiceCompanion');
const bottomLeft = $('bottomLeft');
const speechToggle = $('speechToggle');
const promptText = $('promptText');
const heardHint = $('heardHint');
const voiceMeter = $('voiceMeter');
const voiceBars = voiceMeter ? Array.from(voiceMeter.querySelectorAll('span')) : [];
const infoEl = $('info');
const offlineBadge = $('offlineBadge');
const recentTray = $('recentTray');

// Top Bar & Dialogs
const picturesBtn = $('picturesBtn');
const listNav = $('listNav');
const listPrevBtn = $('listPrevBtn');
const listProgress = $('listProgress');
const listNextBtn = $('listNextBtn');
const listExitBtn = $('listExitBtn');
const revealBtn = $('revealBtn');
const repeatBtn = $('repeatBtn');
const settingsBtn = $('settingsBtn');

const pictureDialog = $('pictureDialog');
const closePicturesBtn = $('closePicturesBtn');
const pictureTabs = $('pictureTabs');
const pictureGrid = $('pictureGrid');

const settingsDialog = $('settingsDialog');
const closeSettingsBtn = $('closeSettingsBtn');
const speedGroup = $('speedGroup');
const phonicsGroup = $('phonicsGroup');
const themeGroup = $('themeGroup');
const practiceToggleBtn = $('practiceToggleBtn');
const practiceStateBadge = $('practiceStateBadge');
const printSheetBtn = $('printSheetBtn');
const spellingListInput = $('spellingListInput');
const starterPackRow = $('starterPackRow');
const startListBtn = $('startListBtn');
const clearListBtn = $('clearListBtn');
const copyListLinkBtn = $('copyListLinkBtn');
const printListBtn = $('printListBtn');
const engineStatusText = $('engineStatusText');

const loadingOverlay = $('loadingOverlay');
const loadingMascot = $('loadingMascot');
const loadingStatus = $('loadingStatus');
const progressBar = $('progressBar');
const startMicBtn = $('startMicBtn');
const dismissLoadingBtn = $('dismissLoadingBtn');

const themeColorMeta = document.querySelector('meta[name="theme-color"]');
const darkSchemeMedia = window.matchMedia?.('(prefers-color-scheme: dark)') || null;

// Central Application State
const MAX_RECENT_WORDS = 8;
const state = {
  word: 'wonderful',
  iconUrl: null,
  speedIndex: 1,
  phonics: false,
  practiceHidden: false,
  theme: 'light',
  pictureCategory: PICTURE_CATALOG[0]?.category || 'Fruit',
  renderedCategory: '',
  hasSpelled: false,
  recent: [],
  list: [],
  listIndex: -1
};

let lastMeterLevel = -1;
let matchSeq = 0;
let mediaController = null;
let resetMascotTimer = null;
let flashClearTimer = null;
let copyLinkResetTimer = null;
let clampRafId = null;
let wakeLockSentinel = null;

// Cached rendered letter glyph nodes for O(1) speech highlighting
let allLetterNodes = [];
let letterNodesByIdx = [];
let activeHighlightNodes = [];
let upperLetterNodes = [];

function announceSR(text) {
  if (!srAnnouncer || !text) return;
  srAnnouncer.textContent = '';
  requestAnimationFrame(() => {
    srAnnouncer.textContent = text;
  });
}

// --- Mascot & Prompt Status ---
function setMascotState(mode, message, { isError = false, heard = '' } = {}) {
  clearTimeout(resetMascotTimer);

  if (speechToggle) {
    speechToggle.innerHTML = renderMascotSvg(mode);
    const isListening = mode === 'listening';
    const isMuted = mode === 'muted';
    speechToggle.title = isListening
      ? 'Speech mode on — click or press M to mute'
      : isMuted
        ? 'Speech mode off — click or press M to listen'
        : isError
          ? 'Speech mode on — click or press M to mute'
          : 'Did not match command — say Spell followed by a word';
    speechToggle.setAttribute(
      'aria-label',
      isListening ? 'Speech mode on' : isMuted ? 'Speech mode off' : isError ? 'Speech mode on' : 'Did not match spelling command'
    );
    speechToggle.setAttribute('aria-pressed', String(isListening || (!isMuted && (speechEngine?.isEnabled ?? true))));
  }

  voiceMeter?.classList.toggle('muted', mode === 'muted');

  if (promptText) {
    promptText.classList.toggle('status-error', isError);
    if (message) {
      promptText.textContent = message;
    } else if (mode === 'listening') {
      promptText.textContent = state.practiceHidden
        ? 'Practice mode — click any blank for a hint'
        : 'Say "Spell ______"';
    } else if (mode === 'muted') {
      promptText.textContent = 'Microphone muted — click the monkey to listen';
    } else {
      promptText.textContent = 'Say "Spell [word]" — for example, "Spell dog"';
    }
  }

  if (heardHint) {
    if (heard) {
      heardHint.textContent = `Heard "${heard.length > 42 ? `${heard.slice(0, 42)}…` : heard}"`;
    } else if (mode === 'listening' || mode === 'muted') {
      heardHint.textContent = '';
    }
  }

  if (mode === 'retry') {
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
  const quantized = clamped > 0.05 ? Math.round(clamped * 20) / 20 : 0;
  if (quantized === lastMeterLevel) return;
  lastMeterLevel = quantized;
  const weights = [0.65, 1.0, 0.75];
  for (let i = 0; i < voiceBars.length; i++) {
    const scale = quantized > 0 ? +(0.25 + quantized * weights[i] * 0.75).toFixed(3) : 0.25;
    voiceBars[i].style.transform = `scaleY(${scale})`;
    voiceBars[i].style.opacity = quantized > 0 ? '0.95' : '0.35';
  }
}

function updateOnlineStatus() {
  if (offlineBadge) offlineBadge.hidden = navigator.onLine !== false;
  updateEngineStatusUI();
}

// --- CSS Container Sizing + Lightweight Overflow Clamp (zero canvas, zero reflow loops) ---
function syncWordScale() {
  if (!wordContainer || !upperEl || !lowerEl) return;
  const chars = Math.max(1, (state.word || '').length);
  wordContainer.style.setProperty('--chars', String(chars));
  upperEl.style.removeProperty('font-size');
  lowerEl.style.removeProperty('font-size');

  if (clampRafId) cancelAnimationFrame(clampRafId);
  clampRafId = requestAnimationFrame(() => {
    clampRafId = null;
    const maxW = wordContainer.clientWidth;
    if (!maxW) return;
    const upperW = upperEl.scrollWidth;
    const lowerW = lowerEl.scrollWidth;
    if (upperW > maxW) {
      const cur = parseFloat(getComputedStyle(upperEl).fontSize);
      upperEl.style.fontSize = `${Math.max(18, Math.floor((cur * maxW * 0.96) / upperW))}px`;
    }
    if (lowerW > maxW) {
      const cur = parseFloat(getComputedStyle(lowerEl).fontSize);
      lowerEl.style.fontSize = `${Math.max(18, Math.floor((cur * maxW * 0.96) / lowerW))}px`;
    }
  });
}

function applyLetterSlotAccessibility(span, isHidden) {
  const ch = span.dataset.letter || '';
  if (isHidden) {
    span.setAttribute('aria-label', 'Reveal letter hint');
    span.title = 'Click for a letter hint';
  } else {
    span.setAttribute('aria-label', `Hear letter ${ch}`);
    span.title = `Hear "${ch}"`;
  }
}

// --- Practice Mode (Cover & Check Active Recall) ---
function setPracticeHidden(hidden, { speakOnReveal = false, cancelActiveSpeech = true } = {}) {
  state.practiceHidden = Boolean(hidden);
  document.body.classList.toggle('practice-hidden', state.practiceHidden);
  for (let i = 0; i < allLetterNodes.length; i++) {
    allLetterNodes[i].classList.toggle('letter-hidden', state.practiceHidden);
    allLetterNodes[i].classList.remove('letter-peeked');
    applyLetterSlotAccessibility(allLetterNodes[i], state.practiceHidden);
  }

  if (revealBtn) revealBtn.hidden = !state.practiceHidden;
  if (practiceToggleBtn && practiceStateBadge) {
    practiceToggleBtn.setAttribute('aria-pressed', String(state.practiceHidden));
    practiceStateBadge.textContent = state.practiceHidden ? 'On' : 'Off';
  }

  if (state.practiceHidden) {
    if (cancelActiveSpeech) speechEngine.cancelSpeech({ resumeListening: true });
    if (promptText) promptText.textContent = 'Practice mode — click any blank for a hint';
    announceSR(`Practice mode on. ${upperLetterNodes.length} hidden letters. Select any slot for a hint.`);
  } else {
    setMascotState(speechEngine.isEnabled ? 'listening' : 'muted');
    if (speakOnReveal && state.word && state.word.toUpperCase() !== 'NO') {
      handleRepeat();
    }
  }
  syncWordScale();
}

function togglePracticeMode() {
  if (!state.word || state.word.toUpperCase() === 'NO') return;
  const nextHidden = !state.practiceHidden;
  setPracticeHidden(nextHidden, { speakOnReveal: !nextHidden });
}

// --- Interactive Letter Rendering & O(1) Sync Highlighting ---
function clearLetterHighlights() {
  clearTimeout(flashClearTimer);
  for (let i = 0; i < activeHighlightNodes.length; i++) {
    activeHighlightNodes[i].classList.remove('highlighted-letter');
  }
  activeHighlightNodes.length = 0;
}

function highlightLetters(indices) {
  clearLetterHighlights();
  if (!Array.isArray(indices) || !indices.length) return;
  for (const idx of indices) {
    const pair = letterNodesByIdx[idx];
    if (!pair) continue;
    for (let i = 0; i < pair.length; i++) {
      pair[i].classList.add('highlighted-letter');
      activeHighlightNodes.push(pair[i]);
    }
  }
}

function flashAllLetters(token) {
  clearLetterHighlights();
  for (let i = 0; i < allLetterNodes.length; i++) {
    allLetterNodes[i].classList.add('highlighted-letter');
    activeHighlightNodes.push(allLetterNodes[i]);
  }
  flashClearTimer = setTimeout(() => {
    if (speechEngine.isTokenCurrent(token)) clearLetterHighlights();
  }, 550);
}

function onLetterTap(ch, idx) {
  if (window.getSelection?.().toString().length > 0) return;
  speechEngine.primeAudio();

  if (state.practiceHidden) {
    const pair = letterNodesByIdx[idx];
    if (pair) {
      for (let i = 0; i < pair.length; i++) {
        pair[i].classList.add('letter-peeked');
        applyLetterSlotAccessibility(pair[i], false);
      }
    }
    const anyStillHidden = upperLetterNodes.some(
      (el) => el.classList.contains('letter-hidden') && !el.classList.contains('letter-peeked')
    );
    if (!anyStillHidden) setPracticeHidden(false, { speakOnReveal: false });
  }

  if (state.phonics && state.word) {
    const units = tokenizePhonics(state.word);
    const match = units.find((u) => u.charIndices.includes(idx));
    if (match) {
      speechEngine.speakPhonicsUnit(match, { rate: getSpeechRate() });
      return;
    }
  }

  speechEngine.speakSingleLetter(ch, idx, { rate: getSpeechRate(), phonicsMode: state.phonics });
}

function createLetterLine(container, chars, rawChars, isUpperLine) {
  container.innerHTML = '';
  const frag = document.createDocumentFragment();
  let charIdx = 0;

  for (let i = 0; i < rawChars.length; i++) {
    const raw = rawChars[i];
    if (raw === ' ') {
      const space = document.createElement('span');
      space.className = 'letter-space';
      space.textContent = ' ';
      frag.appendChild(space);
      continue;
    }

    const span = document.createElement('span');
    span.textContent = chars[i];
    if (/[A-Za-z0-9]/.test(raw)) {
      const thisIdx = charIdx++;
      span.dataset.letter = raw.toUpperCase();
      span.className = state.practiceHidden ? 'letter-glyph letter-hidden' : 'letter-glyph';
      span.setAttribute('role', 'button');
      span.setAttribute('tabindex', '0');
      applyLetterSlotAccessibility(span, state.practiceHidden);
      span.addEventListener('click', () => onLetterTap(raw, thisIdx));
      span.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          onLetterTap(raw, thisIdx);
        }
      });
      allLetterNodes.push(span);
      if (isUpperLine) upperLetterNodes.push(span);
      (letterNodesByIdx[thisIdx] ||= []).push(span);
    }
    frag.appendChild(span);
  }
  container.appendChild(frag);
}

function renderWordStage(word) {
  clearLetterHighlights();
  allLetterNodes = [];
  letterNodesByIdx = [];
  upperLetterNodes = [];
  const rawChars = word.split('');
  createLetterLine(upperEl, word.toUpperCase().split(''), rawChars, true);
  createLetterLine(lowerEl, word.toLowerCase().split(''), rawChars, false);

  if (syllablesEl) {
    const text = word && word.toUpperCase() !== 'NO' ? getSyllables(word) : '';
    syllablesEl.textContent = text;
    syllablesEl.hidden = !text;
  }
  if (pictureContainer) {
    const label = word ? `Hear "${word}" again` : '';
    pictureContainer.title = label;
    pictureContainer.setAttribute('aria-label', label);
  }
}

function setDisplayMode(iconUrl, word = '') {
  const nextUrl = iconUrl || null;
  state.iconUrl = nextUrl;

  if (nextUrl) {
    if (wordImage.getAttribute('src') !== nextUrl) wordImage.src = nextUrl;
    wordImage.alt = word ? `Line drawing for ${word}` : '';
    wordImage.classList.add('is-line-art');
    wordImage.hidden = false;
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
  syncWordScale();
}

wordImage?.addEventListener('error', () => {
  if (wordImage.getAttribute('src') === state.iconUrl) setDisplayMode(null);
});

// --- Dialogs ---
function openModal(el) {
  if (!el) return;
  if (typeof el.showModal === 'function') {
    if (!el.open) el.showModal();
  } else {
    el.setAttribute('open', '');
  }
}

function closeModal(el) {
  if (!el) return;
  if (typeof el.close === 'function' && el.open) el.close();
  else el.removeAttribute('open');
}

function attachLightDismissFallback() {
  if (typeof HTMLDialogElement === 'undefined' || 'closedBy' in HTMLDialogElement.prototype) return;
  const outside = (e, d) => {
    const r = d.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  for (const d of document.querySelectorAll('dialog[closedby="any"]')) {
    let downOutside = false;
    d.addEventListener('pointerdown', (e) => { downOutside = outside(e, d); });
    d.addEventListener('pointerup', (e) => { if (downOutside && outside(e, d)) d.close(); });
  }
}

// --- Pictures & Coloring Shelf ---
function renderPictureDialog({ focusActiveTab = false } = {}) {
  if (!pictureTabs || !pictureGrid) return;
  if (!focusActiveTab && state.renderedCategory === state.pictureCategory && pictureGrid.childElementCount > 0) return;
  state.renderedCategory = state.pictureCategory;

  pictureTabs.innerHTML = '';
  const tabFrag = document.createDocumentFragment();
  PICTURE_CATALOG.forEach((group, idx) => {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.role = 'tab';
    const active = group.category === state.pictureCategory;
    tab.className = `dialog-tab${active ? ' active' : ''}`;
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
    tab.textContent = group.category;
    tab.addEventListener('click', () => {
      state.pictureCategory = group.category;
      renderPictureDialog();
    });
    tab.addEventListener('keydown', (e) => {
      let next = -1;
      if (e.key === 'ArrowRight') next = (idx + 1) % PICTURE_CATALOG.length;
      else if (e.key === 'ArrowLeft') next = (idx - 1 + PICTURE_CATALOG.length) % PICTURE_CATALOG.length;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = PICTURE_CATALOG.length - 1;
      if (next >= 0) {
        e.preventDefault();
        state.pictureCategory = PICTURE_CATALOG[next].category;
        renderPictureDialog({ focusActiveTab: true });
      }
    });
    tabFrag.appendChild(tab);
  });
  pictureTabs.appendChild(tabFrag);
  if (focusActiveTab) pictureTabs.querySelector('.dialog-tab.active')?.focus();

  const group = PICTURE_CATALOG.find((g) => g.category === state.pictureCategory) || PICTURE_CATALOG[0];
  pictureGrid.classList.toggle('cols-3', group.items.length === 6);
  pictureGrid.innerHTML = '';
  const gridFrag = document.createDocumentFragment();

  for (const item of group.items) {
    const card = document.createElement('div');
    card.className = 'picture-card';

    const selectBtn = document.createElement('button');
    selectBtn.type = 'button';
    selectBtn.className = 'picture-card-select';
    selectBtn.setAttribute('aria-label', `Spell ${item.word}`);

    const img = document.createElement('img');
    img.src = item.url;
    img.alt = '';

    const label = document.createElement('span');
    label.className = 'picture-card-word';
    label.textContent = item.word;

    selectBtn.append(img, label);
    selectBtn.addEventListener('click', () => {
      closeModal(pictureDialog);
      handleWordSelected(item.word, { fromCatalog: true, presetIconUrl: item.url });
    });

    const printBtn = document.createElement('button');
    printBtn.type = 'button';
    printBtn.className = 'picture-card-print';
    printBtn.title = `Print coloring sheet for ${item.word}`;
    printBtn.setAttribute('aria-label', `Print coloring sheet for ${item.word}`);
    printBtn.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect width="12" height="8" x="6" y="14"/></svg>';
    printBtn.addEventListener('click', () => {
      closeModal(pictureDialog);
      handleWordSelected(item.word, { fromCatalog: true, presetIconUrl: item.url, autoPrint: true });
    });

    card.append(selectBtn, printBtn);
    gridFrag.appendChild(card);
  }
  pictureGrid.appendChild(gridFrag);
}

// --- Recent Session Tray ---
function loadRecentWords() {
  try {
    const parsed = JSON.parse(sessionStorage.getItem('speak_recent_words') || '[]');
    if (Array.isArray(parsed)) {
      state.recent = parsed.filter((w) => typeof w === 'string' && w.trim()).slice(0, MAX_RECENT_WORDS);
    }
  } catch {}
  renderRecentTray();
}

function recordRecentWord(word) {
  const clean = word.trim();
  if (!clean || clean.toUpperCase() === 'NO') return;
  state.recent = [clean, ...state.recent.filter((w) => w.toLowerCase() !== clean.toLowerCase())].slice(0, MAX_RECENT_WORDS);
  try { sessionStorage.setItem('speak_recent_words', JSON.stringify(state.recent)); } catch {}
  renderRecentTray();
}

function renderRecentTray() {
  if (!recentTray) return;
  recentTray.innerHTML = '';
  if (!state.recent.length) {
    recentTray.classList.remove('has-items');
    return;
  }
  recentTray.classList.add('has-items');
  const frag = document.createDocumentFragment();
  const label = document.createElement('span');
  label.className = 'recent-label';
  label.textContent = 'Recent';
  frag.appendChild(label);

  for (const w of state.recent) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `recent-chip${w.toLowerCase() === state.word.toLowerCase() ? ' active' : ''}`;
    btn.textContent = w.toLowerCase();
    btn.title = `Spell "${w}" again`;
    btn.addEventListener('click', () => handleWordSelected(w, { fromRecent: true }));
    frag.appendChild(btn);
  }
  recentTray.appendChild(frag);
}

function dockBrandHeader() {
  if (state.hasSpelled) return;
  state.hasSpelled = true;
  document.body.classList.add('has-spelled');
  if (voiceCompanion && bottomLeft && voiceCompanion.parentElement !== bottomLeft) {
    bottomLeft.prepend(voiceCompanion);
  }
  syncWordScale();
}

// --- Preferences (All Behind Gear Dialog) ---
function getSpeechRate() {
  return SPEEDS[state.speedIndex].rate;
}

function syncRadioGroup(groupEl, isMatch) {
  groupEl?.querySelectorAll('.seg-btn').forEach((btn) => {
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
    if (cur === -1 || !buttons.length) return;
    e.preventDefault();
    const delta = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
    const nextBtn = buttons[(cur + delta + buttons.length) % buttons.length];
    onSelect(nextBtn);
    nextBtn.focus();
  });
}

function applyTheme(choice) {
  state.theme = ['light', 'dark', 'system'].includes(choice) ? choice : 'light';
  const resolved = state.theme === 'system' ? (darkSchemeMedia?.matches ? 'dark' : 'light') : state.theme;
  document.documentElement.setAttribute('data-theme', resolved);
  themeColorMeta?.setAttribute('content', resolved === 'dark' ? '#171512' : '#2d6a4f');
  syncRadioGroup(themeGroup, (btn) => btn.dataset.themeChoice === state.theme);
}

function setSpeedById(speedId) {
  const idx = SPEEDS.findIndex((s) => s.id === speedId);
  if (idx === -1) return;
  state.speedIndex = idx;
  try { localStorage.setItem('speak_speed', SPEEDS[idx].id); } catch {}
  syncRadioGroup(speedGroup, (btn) => btn.dataset.speed === SPEEDS[idx].id);
}

function setPhonicsMode(enabled) {
  state.phonics = Boolean(enabled);
  try { localStorage.setItem('speak_phonics', String(state.phonics)); } catch {}
  syncRadioGroup(phonicsGroup, (btn) => (btn.dataset.phonics === 'true') === state.phonics);
}

function updateEngineStatusUI() {
  if (!engineStatusText) return;
  const mode = speechEngine?.useWhisper ? 'Offline Whisper speech engine' : 'Browser speech recognition';
  engineStatusText.textContent = `${mode}${navigator.onLine === false ? ' · Offline' : ''}`;
}

function initPreferences() {
  try {
    const savedSpeed = localStorage.getItem('speak_speed');
    const idx = SPEEDS.findIndex((s) => s.id === savedSpeed);
    if (idx !== -1) state.speedIndex = idx;
    state.phonics = localStorage.getItem('speak_phonics') === 'true';
    state.theme = localStorage.getItem('speak_theme') || 'light';
  } catch {}
  applyTheme(state.theme);
  syncRadioGroup(speedGroup, (btn) => btn.dataset.speed === SPEEDS[state.speedIndex].id);
  syncRadioGroup(phonicsGroup, (btn) => (btn.dataset.phonics === 'true') === state.phonics);
}

// --- Weekly Spelling List & Shareable URL Links ---
function getActiveOrDraftList() {
  const parsed = parseSpellingList(spellingListInput?.value || '');
  return parsed.length > 0 ? parsed : state.list;
}

function syncListButtons() {
  const raw = spellingListInput?.value || '';
  const draftCount = parseSpellingList(raw).length;
  const usableCount = draftCount || state.list.length;
  if (startListBtn) startListBtn.disabled = draftCount === 0;
  if (clearListBtn) clearListBtn.disabled = state.list.length === 0 && !raw.trim();
  if (copyListLinkBtn) copyListLinkBtn.disabled = usableCount === 0;
  if (printListBtn) printListBtn.disabled = usableCount === 0;
}

function updateListNavUI() {
  if (!listNav || !listProgress) return;
  const active = state.list.length > 0 && state.listIndex >= 0;
  listNav.hidden = !active;
  if (active) listProgress.textContent = `${state.listIndex + 1} / ${state.list.length}`;
  syncListButtons();
}

function renderStarterPacks() {
  if (!starterPackRow) return;
  starterPackRow.innerHTML = '';
  const frag = document.createDocumentFragment();
  for (const pack of STARTER_LISTS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pack-chip';
    btn.textContent = pack.label;
    btn.title = `Load ${pack.label} spelling list`;
    btn.addEventListener('click', () => {
      if (spellingListInput) spellingListInput.value = pack.words.join(', ');
      syncListButtons();
    });
    frag.appendChild(btn);
  }
  starterPackRow.appendChild(frag);
}

function loadSavedSpellingList() {
  try {
    const parsed = JSON.parse(localStorage.getItem('speak_word_list') || '[]');
    if (Array.isArray(parsed)) {
      state.list = parsed.filter((w) => typeof w === 'string' && w.trim()).slice(0, 30);
      if (spellingListInput && state.list.length) spellingListInput.value = state.list.join('\n');
    }
  } catch {}
  updateListNavUI();
}

function loadSharedListFromUrl() {
  try {
    const param = new URLSearchParams(window.location.search).get('list');
    if (!param) return false;
    const parsed = parseSpellingList(param).filter((w) => !checkIsProfane(w));
    if (!parsed.length) return false;
    state.list = parsed;
    state.listIndex = 0;
    if (spellingListInput) spellingListInput.value = state.list.join('\n');
    try { localStorage.setItem('speak_word_list', JSON.stringify(state.list)); } catch {}
    updateListNavUI();
    return true;
  } catch {
    return false;
  }
}

function startSpellingList(rawText) {
  const parsed = parseSpellingList(rawText);
  if (!parsed.length) {
    spellingListInput?.focus();
    return;
  }
  state.list = parsed;
  state.listIndex = 0;
  try { localStorage.setItem('speak_word_list', JSON.stringify(state.list)); } catch {}
  updateListNavUI();
  closeModal(settingsDialog);
  handleWordSelected(state.list[0], { fromCatalog: true, fromList: true, keepPractice: state.practiceHidden });
}

function stepSpellingList(delta) {
  if (!state.list.length || state.listIndex < 0) return;
  state.listIndex = (state.listIndex + delta + state.list.length) % state.list.length;
  updateListNavUI();
  handleWordSelected(state.list[state.listIndex], {
    fromCatalog: true,
    fromList: true,
    keepPractice: state.practiceHidden
  });
}

async function copyShareableListLink() {
  const words = getActiveOrDraftList();
  if (!words.length) return;
  const url = new URL(window.location.href);
  url.searchParams.set('list', words.join(','));
  const shareUrl = url.toString();
  try {
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(shareUrl);
    else window.history.replaceState(null, '', shareUrl);
    if (copyListLinkBtn) {
      clearTimeout(copyLinkResetTimer);
      copyListLinkBtn.textContent = 'Copied';
      copyLinkResetTimer = setTimeout(() => { copyListLinkBtn.textContent = 'Copy link'; }, 1800);
    }
  } catch {
    window.history.replaceState(null, '', shareUrl);
  }
}

// --- Core Word Flow ---
async function handleWordSelected(
  rawWord,
  { fromRecent = false, fromCatalog = false, fromList = false, presetIconUrl = null, autoPrint = false, keepPractice = false } = {}
) {
  const mySeq = ++matchSeq;
  mediaController?.abort();
  mediaController = new AbortController();
  const { signal } = mediaController;
  const lockToken = speechEngine.acquireLock();

  try {
    const word = String(rawWord || '').trim();
    if (!word) {
      speechEngine.releaseLock(lockToken);
      return;
    }

    if (!fromRecent && !fromCatalog && checkIsProfane(word)) {
      if (state.practiceHidden) setPracticeHidden(false, { cancelActiveSpeech: false });
      state.word = 'NO';
      allLetterNodes = [];
      letterNodesByIdx = [];
      upperLetterNodes = [];
      setDisplayMode(null);
      upperEl.textContent = 'NO';
      lowerEl.textContent = 'no';
      clearLetterHighlights();
      if (syllablesEl) { syllablesEl.textContent = ''; syllablesEl.hidden = true; }
      syncWordScale();
      setMascotState('retry', "Let's pick a different word", { isError: true });
      speechEngine.speakMessage("Let's pick a different word.", getSpeechRate(), lockToken);
      return;
    }

    const stayHidden = Boolean(keepPractice && state.practiceHidden && !autoPrint);
    if (state.practiceHidden && !stayHidden) {
      setPracticeHidden(false, { cancelActiveSpeech: false });
    }

    state.word = word;
    if (!fromList && state.listIndex >= 0) {
      const idx = state.list.findIndex((w) => w.toLowerCase() === word.toLowerCase());
      state.listIndex = idx;
      updateListNavUI();
    }

    dockBrandHeader();
    renderWordStage(word);
    recordRecentWord(word);
    if (stayHidden) setPracticeHidden(true, { cancelActiveSpeech: false });
    else if (speechEngine.isEnabled) setMascotState('listening');

    announceSR(
      stayHidden
        ? `Practice word ${state.listIndex >= 0 ? state.listIndex + 1 : ''}: ${upperLetterNodes.length} hidden letters.`
        : `Spelling ${word}: ${word.toLowerCase().split('').join(' ')}`
    );

    const immediateIcon = presetIconUrl || peekCachedMedia(word)?.iconUrl || null;
    setDisplayMode(immediateIcon, word);

    if (!immediateIcon) {
      resolveWordMedia(word, signal).then((media) => {
        if (!media || mySeq !== matchSeq) return;
        setDisplayMode(media.iconUrl, word);
      });
    }

    if (autoPrint) {
      speechEngine.releaseLock(lockToken);
      await printSingleWorksheet(word, immediateIcon);
      return;
    }

    speechEngine.playEarcon(fromRecent ? 'repeat' : 'match');
    setTimeout(() => {
      if (mySeq !== matchSeq || !speechEngine.isTokenCurrent(lockToken)) return;
      if (stayHidden) {
        speechEngine.speakMessage(word, Math.min(getSpeechRate(), 0.85), lockToken);
      } else {
        speechEngine.speakWord(word, { rate: getSpeechRate(), phonicsMode: state.phonics, token: lockToken });
      }
    }, 80);
  } catch (err) {
    console.warn('handleWordSelected error:', err);
    speechEngine.releaseLock(lockToken);
  }
}

function handleRepeat() {
  if (!state.word || state.word.toUpperCase() === 'NO') return;
  const lockToken = speechEngine.acquireLock();
  speechEngine.playEarcon('repeat');
  setTimeout(() => {
    if (!speechEngine.isTokenCurrent(lockToken)) return;
    if (state.practiceHidden) {
      speechEngine.speakMessage(state.word, Math.min(getSpeechRate(), 0.85), lockToken);
    } else {
      speechEngine.speakWord(state.word, { rate: getSpeechRate(), phonicsMode: state.phonics, token: lockToken });
    }
  }, 80);
}

// --- Wake Lock ---
async function requestWakeLock() {
  if (document.visibilityState !== 'visible') return;
  if ('wakeLock' in navigator && typeof navigator.wakeLock?.request === 'function') {
    try {
      if (wakeLockSentinel && !wakeLockSentinel.released) return;
      wakeLockSentinel = await navigator.wakeLock.request('screen');
      wakeLockSentinel.addEventListener('release', () => { wakeLockSentinel = null; });
    } catch {}
  }
}

// --- Speech Engine Wiring ---
const speechEngine = new SpeechEngine({
  onListeningState: (s) => {
    infoEl.textContent = '';
    if (s === 'waiting-gesture') {
      setMascotState('listening', 'Tap anywhere to start microphone');
    } else if (s === 'tap-to-start') {
      setMascotState('muted', 'Tap the monkey to listen');
    } else {
      setMascotState('listening');
    }
  },
  onAudioLevel: updateVoiceMeter,
  onHighlightLetters: highlightLetters,
  onFlashAll: flashAllLetters,
  onClearHighlights: clearLetterHighlights,
  onWordMatched: (word) => {
    closeModal(pictureDialog);
    closeModal(settingsDialog);
    handleWordSelected(word);
  },
  onUnmatchedSpeech: (transcript) => setMascotState('retry', '', { heard: transcript }),
  onMicBlocked: (reason) => {
    setMascotState('muted');
    infoEl.textContent =
      reason === 'ios-dictation'
        ? 'Turn on Dictation in iOS Settings → Keyboard, or use Pictures'
        : 'Microphone access blocked — allow access in browser settings and click the monkey';
  },
  onWhisperProgress: (pct, text) => {
    openModal(loadingOverlay);
    if (startMicBtn && !speechEngine.whisperReady) startMicBtn.style.display = 'none';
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
      if (loadingOverlay?.open) {
        closeModal(loadingOverlay);
        speechEngine.startWhisperMic();
      }
    }, 700);
  },
  onWhisperError: () => {
    closeModal(loadingOverlay);
    setMascotState('muted', 'Speech engine unavailable — click the monkey to retry', { isError: true });
    infoEl.textContent = 'Could not load offline speech engine — check your connection and retry';
  }
});

// --- Event Listeners ---
picturesBtn?.addEventListener('click', () => {
  renderPictureDialog();
  openModal(pictureDialog);
});
closePicturesBtn?.addEventListener('click', () => closeModal(pictureDialog));

settingsBtn?.addEventListener('click', () => {
  updateEngineStatusUI();
  if (spellingListInput && state.list.length && !spellingListInput.value.trim()) {
    spellingListInput.value = state.list.join('\n');
  }
  syncListButtons();
  openModal(settingsDialog);
});
closeSettingsBtn?.addEventListener('click', () => closeModal(settingsDialog));

revealBtn?.addEventListener('click', () => setPracticeHidden(false, { speakOnReveal: true }));
repeatBtn?.addEventListener('click', handleRepeat);

wireRadioGroup(speedGroup, (btn) => setSpeedById(btn.dataset.speed));
wireRadioGroup(phonicsGroup, (btn) => setPhonicsMode(btn.dataset.phonics === 'true'));
wireRadioGroup(themeGroup, (btn) => {
  applyTheme(btn.dataset.themeChoice);
  try { localStorage.setItem('speak_theme', state.theme); } catch {}
});

practiceToggleBtn?.addEventListener('click', () => {
  closeModal(settingsDialog);
  togglePracticeMode();
});
printSheetBtn?.addEventListener('click', () => {
  closeModal(settingsDialog);
  printSingleWorksheet(state.word, state.iconUrl);
});

spellingListInput?.addEventListener('input', syncListButtons);
startListBtn?.addEventListener('click', () => startSpellingList(spellingListInput?.value || ''));
clearListBtn?.addEventListener('click', () => {
  state.list = [];
  state.listIndex = -1;
  if (spellingListInput) spellingListInput.value = '';
  try { localStorage.removeItem('speak_word_list'); } catch {}
  updateListNavUI();
});
copyListLinkBtn?.addEventListener('click', copyShareableListLink);
printListBtn?.addEventListener('click', () => {
  closeModal(settingsDialog);
  printWeeklyListWorksheet(getActiveOrDraftList());
});
listPrevBtn?.addEventListener('click', () => stepSpellingList(-1));
listNextBtn?.addEventListener('click', () => stepSpellingList(1));
listExitBtn?.addEventListener('click', () => {
  state.listIndex = -1;
  updateListNavUI();
});

syllablesEl?.addEventListener('click', () => {
  if (window.getSelection?.().toString().length > 0 || !state.word || state.word.toUpperCase() === 'NO') return;
  speechEngine.speakSlowWord(state.word);
});
syllablesEl?.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && state.word && state.word.toUpperCase() !== 'NO') {
    e.preventDefault();
    e.stopPropagation();
    speechEngine.speakSlowWord(state.word);
  }
});

pictureContainer?.addEventListener('click', handleRepeat);
pictureContainer?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    e.stopPropagation();
    handleRepeat();
  }
});

speechToggle?.addEventListener('click', () => {
  matchSeq++;
  mediaController?.abort();
  const enabled = speechEngine.toggleEnabled();
  if (enabled) {
    infoEl.textContent = '';
    requestWakeLock();
    setMascotState(speechEngine.useWhisper && !speechEngine.whisperReady ? 'retry' : 'listening',
      speechEngine.useWhisper && !speechEngine.whisperReady ? 'Loading speech engine...' : '');
  } else {
    setMascotState('muted');
  }
});

function dismissWhisperLoading() {
  closeModal(loadingOverlay);
  speechEngine.dismissWhisperInit();
  setMascotState('muted', 'Voice paused — use Pictures or click the monkey to load voice');
}
startMicBtn?.addEventListener('click', () => {
  closeModal(loadingOverlay);
  requestWakeLock();
  speechEngine.startWhisperMic();
});
dismissLoadingBtn?.addEventListener('click', dismissWhisperLoading);
loadingOverlay?.addEventListener('cancel', (e) => {
  e.preventDefault();
  dismissWhisperLoading();
});

document.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (pictureDialog?.open || settingsDialog?.open || loadingOverlay?.open) return;
  const active = document.activeElement;
  const tag = active?.tagName;
  const role = active?.getAttribute?.('role') || '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

  const isInteractiveFocused = tag === 'BUTTON' || tag === 'A' || role === 'button' || role === 'link' || role === 'tab' || role === 'radio';
  const key = e.key.toLowerCase();

  if ((e.key === ' ' && !isInteractiveFocused) || key === 'r') {
    e.preventDefault();
    handleRepeat();
  } else if (key === 'm') {
    e.preventDefault();
    speechToggle?.click();
  } else if (key === 'p') {
    e.preventDefault();
    setPhonicsMode(!state.phonics);
  } else if (key === 's') {
    e.preventDefault();
    setSpeedById(SPEEDS[(state.speedIndex + 1) % SPEEDS.length].id);
  } else if (key === 'h') {
    e.preventDefault();
    togglePracticeMode();
  } else if (key === 'b') {
    e.preventDefault();
    renderPictureDialog();
    openModal(pictureDialog);
  } else if (e.key === ',') {
    e.preventDefault();
    settingsBtn?.click();
  } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && state.list.length > 0 && state.listIndex >= 0) {
    e.preventDefault();
    stepSpellingList(e.key === 'ArrowRight' ? 1 : -1);
  } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && state.recent.length > 1) {
    e.preventDefault();
    const cur = state.recent.findIndex((w) => w.toLowerCase() === state.word.toLowerCase());
    const delta = e.key === 'ArrowRight' ? 1 : -1;
    handleWordSelected(state.recent[cur === -1 ? 0 : (cur + delta + state.recent.length) % state.recent.length], { fromRecent: true });
  }
});

window.addEventListener('online', updateOnlineStatus);
window.addEventListener('offline', updateOnlineStatus);
darkSchemeMedia?.addEventListener?.('change', () => {
  if (state.theme === 'system') applyTheme('system');
});
const hasWakeLock = 'wakeLock' in navigator && typeof navigator.wakeLock?.request === 'function';
document.addEventListener('visibilitychange', () => {
  const hidden = document.visibilityState !== 'visible';
  speechEngine.handleVisibilityChange(hidden);
  if (!hidden && hasWakeLock) requestWakeLock();
});
if (hasWakeLock) window.addEventListener('focus', requestWakeLock);
window.addEventListener('pointerdown', () => {
  speechEngine.primeAudio();
  if (hasWakeLock && !wakeLockSentinel) requestWakeLock();
}, { passive: true });
window.addEventListener('resize', syncWordScale);
window.addEventListener('orientationchange', syncWordScale);
bindPrintLifecycle(() => ({ word: state.word, iconUrl: state.iconUrl }));

// --- Bootstrap ---
attachLightDismissFallback();
if (loadingMascot) loadingMascot.innerHTML = renderMascotSvg('listening');
setMascotState('listening');
initPreferences();
renderStarterPacks();
updateOnlineStatus();
loadRecentWords();
loadSavedSpellingList();

if (loadSharedListFromUrl() && state.list.length > 0) {
  state.word = state.list[0];
  dockBrandHeader();
  renderWordStage(state.word);
  const immediateIcon = peekCachedMedia(state.word)?.iconUrl || null;
  setDisplayMode(immediateIcon, state.word);
  if (!immediateIcon) {
    const seq = matchSeq;
    resolveWordMedia(state.word).then((media) => {
      if (media && seq === matchSeq) setDisplayMode(media.iconUrl, state.word);
    });
  }
} else {
  renderWordStage(state.word);
  syncWordScale();
}

requestWakeLock();
speechEngine.init();
updateEngineStatusUI();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.warn('Service Worker registration failed:', err);
    });
  });
}
