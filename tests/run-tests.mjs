// Behavioral unit tests for Speak N Spell core modules (Node built-in assert, zero dependencies)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  extractTargetWord,
  splitWordSyllables,
  getSyllables,
  tokenizePhonics,
  getPhonicsGuide,
  checkIsProfane,
  parseSpellingList,
  PHONICS_SOUNDS,
  STARTER_LISTS
} from '../js/syllables.js';
import {
  OFFLINE_STARTER_ICONS,
  PICTURE_CATALOG,
  isSafeHttpsUrl,
  singularizeWord,
  pickRelevantOutlineIcon,
  peekCachedMedia,
  resolveWordMedia
} from '../js/media.js';
import { SpeechEngine, formatSpokenLetter } from '../js/speech-engine.js';
import {
  WhisperFallback,
  flattenFloat32Arrays,
  resampleTo16k,
  flattenAndResampleTo16k,
  isWhisperHallucination
} from '../js/whisper-fallback.js';
import { renderMascotSvg } from '../js/mascot.js';
import { BUNDLED_ICON_KEYS, getBundledIconUri } from '../js/starter-icons.js';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
}

// 1. Transcript extraction
test('extractTargetWord: prompts, sight words, phrases, smart quotes, and echo rejection', () => {
  assert.equal(extractTargetWord('How do you spell chicken?'), 'chicken');
  assert.equal(extractTargetWord('How do you spell, "chicken"?'), 'chicken');
  assert.equal(extractTargetWord('Spell dog'), 'dog');
  assert.equal(extractTargetWord('Please spell the word elephant for me'), 'elephant');
  assert.equal(extractTargetWord('Can you spell a dinosaur please'), 'dinosaur');
  assert.equal(extractTargetWord('Spell San Francisco'), 'San Francisco');
  assert.equal(extractTargetWord("How do you spell don't"), "don't");
  assert.equal(extractTargetWord('How do you spell ice-cream'), 'ice-cream');
  assert.equal(extractTargetWord('Spell one two three four five six'), 'one two three four');

  // Kindergarten sight words
  assert.equal(extractTargetWord('How do you spell the'), 'the');
  assert.equal(extractTargetWord('Spell a'), 'a');
  assert.equal(extractTargetWord('How do you spell please'), 'please');
  assert.equal(extractTargetWord('Spell what'), 'what');

  // Custom names & punctuation normalization
  assert.equal(extractTargetWord('How do you spell Eva'), 'aoife');
  assert.equal(extractTargetWord('Spell Megan'), 'meaghan');
  assert.equal(extractTargetWord('Spell “dog”'), 'dog');
  assert.equal(extractTargetWord('How do you spell ‘don’t’?'), "don't");
  assert.equal(extractTargetWord('Spell — cat'), 'cat');
  assert.equal(extractTargetWord('How do you spell spells?'), 'spells');

  // Noise & self-echo rejection
  assert.equal(extractTargetWord('ill check in'), null);
  assert.equal(extractTargetWord('Spell ---'), null);
  assert.equal(extractTargetWord('cat is spelled C, A, T'), null);
  assert.equal(extractTargetWord('C, A, T spells cat'), null);
  assert.equal(extractTargetWord(''), null);
});

// 2. Syllables & digraph-aware phonics
test('splitWordSyllables and getSyllables handle silent-e, plurals, digraphs, and compounds', () => {
  assert.deepEqual(splitWordSyllables('cake'), ['cake']);
  assert.deepEqual(splitWordSyllables('cakes'), ['cakes']);
  assert.deepEqual(splitWordSyllables('whales'), ['whales']);
  assert.deepEqual(splitWordSyllables('walked'), ['walked']);
  assert.deepEqual(splitWordSyllables('apples'), ['ap', 'ples']);
  assert.deepEqual(splitWordSyllables('turtles'), ['tur', 'tles']);
  assert.deepEqual(splitWordSyllables('butterfly'), ['but', 'ter', 'fly']);
  assert.deepEqual(splitWordSyllables('dinosaur'), ['di', 'no', 'saur']);
  assert.deepEqual(splitWordSyllables('wishes'), ['wish', 'es']);
  assert.deepEqual(splitWordSyllables('watches'), ['watch', 'es']);
  assert.deepEqual(splitWordSyllables('kitchen'), ['kitch', 'en']);
  assert.deepEqual(splitWordSyllables('station'), ['sta', 'tion']);
  assert.deepEqual(splitWordSyllables('ice-cream'), ['ice', 'cream']);
  assert.equal(getSyllables('wonderful'), 'won · der · ful');
  assert.equal(getSyllables('chicken'), 'chick · en');
  assert.equal(getSyllables('San Francisco'), 'San · Fran · cis · co');
});

test('tokenizePhonics applies Science-of-Reading digraphs, VCe silent-e, soft c/g, silent pairs, and final -y', () => {
  const chicken = tokenizePhonics('chicken');
  assert.deepEqual(chicken.map((u) => u.grapheme), ['ch', 'i', 'ck', 'e', 'n']);
  assert.deepEqual(chicken[0].charIndices, [0, 1]);
  assert.deepEqual(chicken[2].charIndices, [3, 4]);
  assert.equal(getPhonicsGuide('chicken'), 'chuh · ih · kuh · eh · nnn');

  const butterfly = tokenizePhonics('butterfly');
  assert.deepEqual(butterfly.map((u) => u.grapheme), ['b', 'u', 'tt', 'er', 'f', 'l', 'y']);
  assert.equal(getPhonicsGuide('butterfly'), 'buh · uh · tuh · er · fff · ull · eye');

  // VCe silent-e long vowels
  assert.equal(getPhonicsGuide('cake'), 'kuh · ay · kuh · silent e');
  assert.equal(getPhonicsGuide('bike'), 'buh · eye · kuh · silent e');
  assert.equal(getPhonicsGuide('whale'), 'wuh · ay · ull · silent e');
  assert.equal(tokenizePhonics('cake').at(-1).silent, true);

  // Silent consonant pairs & trigraphs/quads
  assert.equal(getPhonicsGuide('knight'), 'nnn · eye · tuh');
  assert.equal(getPhonicsGuide('write'), 'rrr · eye · tuh · silent e');
  assert.equal(getPhonicsGuide('lamb'), 'ull · ah · mmm');
  assert.equal(getPhonicsGuide('station'), 'sss · tuh · ah · shun');
  assert.equal(getPhonicsGuide('school'), 'skuh · oo · ull');

  // Soft c/g vs hard g exceptions & final -y
  assert.equal(getPhonicsGuide('city'), 'sss · ih · tuh · ee');
  assert.equal(getPhonicsGuide('giant'), 'juh · ih · ah · nnn · tuh');
  assert.equal(getPhonicsGuide('orange'), 'or · ah · nnn · juh · silent e');
  assert.equal(getPhonicsGuide('girl'), 'guh · er · ull');
  assert.equal(getPhonicsGuide('happy'), 'huh · ah · puh · ee');
  assert.equal(getPhonicsGuide('fly'), 'fff · ull · eye');
  assert.equal(getPhonicsGuide('cat'), 'kuh · ah · tuh');
  assert.equal(getPhonicsGuide(''), '');

  assert.ok(STARTER_LISTS.length >= 4);
  for (const ch of 'abcdefghijklmnopqrstuvwxyz0123456789') {
    assert.ok(typeof PHONICS_SOUNDS[ch] === 'string' && PHONICS_SOUNDS[ch].length > 0);
  }
});

// 3. On-device profanity filter & spelling list parser
test('checkIsProfane is fast, catches leetspeak/repeats, and avoids Scunthorpe false positives', () => {
  assert.equal(checkIsProfane('poop'), true);
  assert.equal(checkIsProfane('big fart'), true);
  assert.equal(checkIsProfane('sh1t'), true);
  assert.equal(checkIsProfane('fuuuuck'), true);
  assert.equal(checkIsProfane('p00p'), true);
  for (const safe of ['grass', 'class', 'hello', 'shell', 'butterfly', 'grape', 'peacock', 'raccoon', 'scrap', 'cocktail', 'assassin']) {
    assert.equal(checkIsProfane(safe), false, `False positive on safe word: ${safe}`);
  }
  const t0 = performance.now();
  for (let i = 0; i < 1000; i++) checkIsProfane('butterfly');
  assert.ok(performance.now() - t0 < 50);
});

test('parseSpellingList trims, deduplicates, filters punctuation, and caps at 30', () => {
  assert.deepEqual(
    parseSpellingList('apple, Banana\nAPPLE, ---, ice-cream\n\n  turtle  '),
    ['apple', 'Banana', 'ice-cream', 'turtle']
  );
  const big = Array.from({ length: 40 }, (_, i) => `word${i}`).join('\n');
  assert.equal(parseSpellingList(big).length, 30);
});

// 4. Self-hosted line-art icons, plural singularization, & relevance scoring
test('singularizeWord and pickRelevantOutlineIcon resolve clean nouns and reject noise', () => {
  assert.equal(singularizeWord('apples'), 'apple');
  assert.equal(singularizeWord('butterflies'), 'butterfly');
  assert.equal(singularizeWord('cookies'), 'cookie');
  assert.equal(singularizeWord('leaves'), 'leaf');
  assert.equal(singularizeWord('mice'), 'mouse');
  assert.equal(singularizeWord('octopus'), 'octopus');

  assert.equal(pickRelevantOutlineIcon(['tabler:thermometer', 'lucide:theater'], 'the'), null);
  assert.equal(pickRelevantOutlineIcon(['tabler:forklift', 'tabler:format'], 'for'), null);
  assert.equal(
    pickRelevantOutlineIcon(['tabler:category', 'lucide:cat-off', 'lucide:cat'], 'cat'),
    'https://api.iconify.design/lucide/cat.svg?color=%231d1a16'
  );
  assert.equal(
    pickRelevantOutlineIcon(['tabler:brand-apple', 'lucide:apple'], 'apples'),
    'https://api.iconify.design/lucide/apple.svg?color=%231d1a16'
  );
});

test('all catalog and starter icons are self-hosted data:image/svg+xml URIs with 0ms peek', () => {
  assert.ok(BUNDLED_ICON_KEYS.length >= 230, `Expected >= 230 bundled SVGs, got ${BUNDLED_ICON_KEYS.length}`);
  for (const key of BUNDLED_ICON_KEYS) {
    assert.ok(getBundledIconUri(key)?.startsWith('data:image/svg+xml;charset=utf-8,'));
  }
  for (const group of PICTURE_CATALOG) {
    for (const item of group.items) {
      assert.ok(item.url.startsWith('data:image/svg+xml;charset=utf-8,'));
    }
  }
  for (const url of Object.values(OFFLINE_STARTER_ICONS)) {
    assert.ok(url.startsWith('data:image/svg+xml;charset=utf-8,'));
  }
  assert.ok(peekCachedMedia('apples')?.iconUrl.startsWith('data:image/svg+xml;charset=utf-8,'));
  assert.ok(peekCachedMedia('butterflies')?.iconUrl.startsWith('data:image/svg+xml;charset=utf-8,'));
  assert.ok(peekCachedMedia('pandas')?.iconUrl.startsWith('data:image/svg+xml;charset=utf-8,'));
  assert.ok(peekCachedMedia('volcanoes')?.iconUrl.startsWith('data:image/svg+xml;charset=utf-8,'));
  assert.equal(peekCachedMedia('xylophone'), null);
});

test('isSafeHttpsUrl enforces https only', () => {
  assert.equal(isSafeHttpsUrl('https://api.iconify.design/lucide/cat.svg'), true);
  assert.equal(isSafeHttpsUrl('http://example.com'), false);
  assert.equal(isSafeHttpsUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpsUrl('data:text/html,<script>1</script>'), false);
});

// 5. SpeechEngine single-queue TTS, digraph phonics steps, & lock lifecycle
test('SpeechEngine lock lifecycle, letter queue, and digraph phonics queue', () => {
  const eng = new SpeechEngine();
  const t1 = eng.acquireLock();
  assert.equal(eng.isSpeaking, true);
  assert.equal(eng.isTokenCurrent(t1), true);

  const t2 = eng.acquireLock();
  assert.equal(eng.isTokenCurrent(t1), false);
  eng.releaseLock(t1);
  assert.equal(eng.isSpeaking, true);

  const captured = [];
  eng.runUtteranceQueue = (steps) => {
    captured.push(...steps);
    return t2;
  };
  eng.speakWord("don't");
  assert.deepEqual(captured.map((s) => s.text), ["don't is spelled", 'D.', 'O.', 'N.', 'T.', "don't"]);

  captured.length = 0;
  eng.speakWord('chicken', { phonicsMode: true });
  assert.deepEqual(
    captured.map((s) => s.text),
    ['C H says chuh.', 'I says ih.', 'C K says kuh.', 'E says eh.', 'N says nnn.', 'chicken']
  );
  assert.deepEqual(captured[0].charIndices, [0, 1]);
  assert.deepEqual(captured[2].charIndices, [3, 4]);

  captured.length = 0;
  eng.speakWord('cake', { phonicsMode: true });
  assert.deepEqual(
    captured.map((s) => s.text),
    ['C says kuh.', 'A says ay.', 'K says kuh.', 'Silent E.', 'cake']
  );

  captured.length = 0;
  eng.speakWord('---', { token: t2 });
  assert.equal(captured.length, 0);
  eng.cancelSpeech();
  assert.equal(eng.isSpeaking, false);
  assert.equal(formatSpokenLetter('a'), 'A.');

  // Locale normalization & paused synthesis recovery in runUtteranceQueue
  const prevWin = globalThis.window;
  const prevUtterance = globalThis.SpeechSynthesisUtterance;
  try {
    let resumeCalls = 0;
    const spoken = [];
    globalThis.SpeechSynthesisUtterance = class {
      constructor(text) { this.text = text; this.lang = ''; this.voice = null; this.rate = 1; this.volume = 1; this.pitch = 1; }
    };
    globalThis.window = {
      speechSynthesis: {
        paused: true,
        speaking: false,
        resume() { resumeCalls++; this.paused = false; },
        cancel() {},
        speak(u) { spoken.push(u); },
        getVoices() { return [{ name: 'Mock US', lang: 'en_US', default: true, localService: true }]; }
      }
    };
    const engTts = new SpeechEngine();
    engTts.runUtteranceQueue([{ text: 'apple', rate: 0.9, pauseAfterMs: 0 }]);
    assert.equal(resumeCalls, 1);
    assert.equal(spoken.length, 1);
    assert.equal(spoken[0].lang, 'en-US');
    engTts.cancelSpeech();
  } finally {
    if (prevWin === undefined) delete globalThis.window;
    else globalThis.window = prevWin;
    if (prevUtterance === undefined) delete globalThis.SpeechSynthesisUtterance;
    else globalThis.SpeechSynthesisUtterance = prevUtterance;
  }

  // iOS Safari safety: visibilitychange suspends mic & service-not-allowed does not force 40MB Whisper download
  let iosReason = '';
  let whisperStarted = false;
  const iosEng = new SpeechEngine({
    onMicBlocked: (reason) => { iosReason = reason; }
  });
  iosEng.isIOS = true;
  iosEng.switchToWhisper = () => { whisperStarted = true; };
  let stopped = false;
  iosEng.recognition = { stop() { stopped = true; } };
  iosEng.handleVisibilityChange(true);
  assert.equal(stopped, true);
  assert.equal(iosEng.pausedForBackground, true);
  assert.equal(whisperStarted, false);
  assert.equal(iosReason, '');
});

// 6. Lazy WhisperFallback DSP, hallucination filtering, error recovery & mic dedup
test('WhisperFallback DSP fused resampler matches two-pass and filters hallucinations', () => {
  const flat = flattenFloat32Arrays([new Float32Array([1, 2]), new Float32Array([3, 4, 5])]);
  assert.deepEqual(Array.from(flat), [1, 2, 3, 4, 5]);

  const orig = new Float32Array(48000);
  for (let i = 0; i < orig.length; i++) orig[i] = Math.sin(i * 0.01);
  const resampled = resampleTo16k(orig, 48000);
  const fused = flattenAndResampleTo16k([orig.subarray(0, 12000), orig.subarray(12000, 31000), orig.subarray(31000)], 48000);
  assert.equal(fused.length, 16000);
  let maxErr = 0;
  for (let i = 0; i < fused.length; i++) maxErr = Math.max(maxErr, Math.abs(fused[i] - resampled[i]));
  assert.ok(maxErr < 1e-5);

  assert.equal(isWhisperHallucination(''), true);
  assert.equal(isWhisperHallucination('Thank you.'), true);
  assert.equal(isWhisperHallucination('[BLANK_AUDIO]'), true);
  assert.equal(isWhisperHallucination('How do you spell cat?'), false);
});

await (async () => {
  let blockedCount = 0;
  const engFail = new SpeechEngine({ onMicBlocked: () => { blockedCount++; } });
  const wfFail = new WhisperFallback(engFail);
  wfFail.ready = true;
  engFail.useWhisper = true;
  engFail.whisper = wfFail;
  await wfFail.startMic();
  assert.equal(engFail.isEnabled, false);
  assert.equal(blockedCount, 1);

  // Concurrent startMic calls share one getUserMedia invocation
  let gumCalls = 0;
  const prevWindow = globalThis.window;
  const prevNavigator = globalThis.navigator;
  try {
    globalThis.window = {
      AudioContext: class {
        constructor() { this.state = 'running'; this.destination = {}; }
        suspend() { this.state = 'suspended'; return Promise.resolve(); }
        resume() { this.state = 'running'; return Promise.resolve(); }
        createMediaStreamSource() { return { connect() {} }; }
        createGain() { return { gain: { value: 1 }, connect() {} }; }
        createScriptProcessor() { return { connect() {}, onaudioprocess: null }; }
      }
    };
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        mediaDevices: {
          async getUserMedia() {
            gumCalls++;
            await new Promise((r) => setTimeout(r, 15));
            return { getTracks: () => [{ stop() {} }] };
          }
        }
      }
    });

    let listening = 0;
    const engDedup = new SpeechEngine({ onListeningState: (s) => { if (s === 'listening') listening++; } });
    const wfDedup = new WhisperFallback(engDedup);
    wfDedup.ready = true;
    engDedup.useWhisper = true;
    engDedup.whisper = wfDedup;
    await Promise.all([wfDedup.startMic(), wfDedup.startMic()]);
    assert.equal(gumCalls, 1);
    assert.equal(listening, 1);

    // dismissInit terminates worker cleanly
    let terminated = false;
    wfDedup.ready = false;
    wfDedup.initStarted = true;
    wfDedup.worker = { terminate() { terminated = true; } };
    engDedup.dismissWhisperInit();
    assert.equal(terminated, true);
    assert.equal(wfDedup.worker, null);
    assert.equal(engDedup.isEnabled, false);
  } finally {
    globalThis.window = prevWindow;
    if (prevNavigator === undefined) delete globalThis.navigator;
    else Object.defineProperty(globalThis, 'navigator', { configurable: true, value: prevNavigator });
  }
  passed++;
})();

// 7. Offline media safety (no cache poisoning, starter words still work offline)
await (async () => {
  const prevNav = globalThis.navigator;
  try {
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: false } });
    const apple = await resolveWordMedia('apple');
    assert.ok(apple.iconUrl?.startsWith('data:image/svg+xml;charset=utf-8,'));
    const unknown = await resolveWordMedia('xylophone-offline-test');
    assert.equal(unknown.iconUrl, null);
    assert.equal(peekCachedMedia('xylophone-offline-test'), null);
  } finally {
    if (prevNav === undefined) delete globalThis.navigator;
    else Object.defineProperty(globalThis, 'navigator', { configurable: true, value: prevNav });
  }
  passed++;
})();

// 8. Mascot SVG & core app packaging integrity
test('mascot SVGs are static/emoji-free and SW precaches all JS modules', () => {
  for (const state of ['listening', 'retry', 'muted']) {
    const svg = renderMascotSvg(state);
    assert.ok(svg.startsWith('<svg') && svg.endsWith('</svg>'));
    assert.ok(!/[\u{1F300}-\u{1FAFF}]/u.test(svg));
  }
  const swSource = readFileSync(resolve(rootDir, 'sw.js'), 'utf8');
  for (const mod of ['js/app.js', 'js/mascot.js', 'js/media.js', 'js/print.js', 'js/starter-icons.js', 'js/speech-engine.js', 'js/syllables.js', 'js/vad-worklet.js', 'js/whisper-fallback.js', 'js/whisper-worker.js']) {
    assert.ok(swSource.includes(mod), `sw.js missing module: ${mod}`);
  }
  const html = readFileSync(resolve(rootDir, 'index.html'), 'utf8');
  assert.ok(!html.includes('en.wikipedia.org') && !html.includes('vector.profanity.dev') && !html.includes('fonts.googleapis.com'));
  assert.ok(/Updated<\/span><span class="tabular">\d{4}-\d{2}-\d{2} \d{2}:\d{2} (?:EST|EDT)<\/span>/.test(html));

  // WCAG 2.1 AA contrast invariant (>= 4.5:1) across all light/dark text tokens
  const lum = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.722 * 0 + 0.0722 * b;
  };
  const ratio = (a, b) => {
    const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (l1 + 0.05) / (l2 + 0.05);
  };
  const css = readFileSync(resolve(rootDir, 'styles.css'), 'utf8');
  assert.ok(css.includes('--text-muted: #5f564b;') && css.includes('--text-muted: #a39b8f;'));
  for (const [fg, bg] of [
    ['#1d1914', '#f4efe4'], ['#584f43', '#f4efe4'], ['#5f564b', '#e8e0d0'], ['#2d6a4f', '#f4efe4'], ['#ffffff', '#2d6a4f'],
    ['#efe9de', '#171512'], ['#afa79b', '#171512'], ['#a39b8f', '#2a2620'], ['#74c69d', '#171512'], ['#0c1f17', '#74c69d']
  ]) {
    assert.ok(ratio(fg, bg) >= 4.5, `WCAG AA contrast fail: ${fg} on ${bg} (${ratio(fg, bg).toFixed(2)}:1)`);
  }
});

console.log(`All ${passed} test suites passed.`);
