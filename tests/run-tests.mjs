// Automated unit tests for Speak N Spell core modules (Node built-in assert, zero dependencies)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  extractTargetWord,
  splitWordSyllables,
  getSyllables,
  getPhonicsGuide,
  checkIsProfane,
  parseSpellingList,
  PHONICS_SOUNDS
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
import {
  SpeechEngine,
  flattenFloat32Arrays,
  resampleTo16k,
  flattenAndResampleTo16k,
  isWhisperHallucination,
  formatSpokenLetter
} from '../js/speech-engine.js';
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
test('extractTargetWord: standard prompts', () => {
  assert.equal(extractTargetWord('How do you spell chicken?'), 'chicken');
  assert.equal(extractTargetWord('How do you spell, "chicken"?'), 'chicken');
  assert.equal(extractTargetWord('Spell dog'), 'dog');
  assert.equal(extractTargetWord('Please spell the word elephant for me'), 'elephant');
  assert.equal(extractTargetWord('Can you spell a dinosaur please'), 'dinosaur');
  assert.equal(extractTargetWord('Spell out butterfly thanks'), 'butterfly');
});

test('extractTargetWord: multi-word phrases and apostrophes', () => {
  assert.equal(extractTargetWord('Spell San Francisco'), 'San Francisco');
  assert.equal(extractTargetWord('How do you spell Madison Square Garden'), 'Madison Square Garden');
  assert.equal(extractTargetWord("How do you spell don't"), "don't");
  assert.equal(extractTargetWord('How do you spell ice-cream'), 'ice-cream');
  assert.equal(extractTargetWord('Spell one two three four five six'), 'one two three four');
});

test('extractTargetWord: kindergarten sight words work instead of failing', () => {
  assert.equal(extractTargetWord('How do you spell the'), 'the');
  assert.equal(extractTargetWord('Spell a'), 'a');
  assert.equal(extractTargetWord('How do you spell please'), 'please');
  assert.equal(extractTargetWord('Spell you'), 'you');
  assert.equal(extractTargetWord('Spell what'), 'what');
  assert.equal(extractTargetWord('Spell for'), 'for');
});

test('extractTargetWord: custom family pronunciations', () => {
  assert.equal(extractTargetWord('How do you spell Eva'), 'aoife');
  assert.equal(extractTargetWord('Spell Megan'), 'meaghan');
});

test('extractTargetWord: handles smart quotes, em dashes, and "spell spells" without echo leaks', () => {
  assert.equal(extractTargetWord('Spell “dog”'), 'dog');
  assert.equal(extractTargetWord('How do you spell ‘don’t’?'), "don't");
  assert.equal(extractTargetWord('Spell — cat'), 'cat');
  assert.equal(extractTargetWord('How do you spell spells?'), 'spells');
  assert.equal(extractTargetWord('ill check in'), null);
  assert.equal(extractTargetWord('hello how are you'), null);
  assert.equal(extractTargetWord('How do you spell'), null);
  assert.equal(extractTargetWord('Spell -'), null);
  assert.equal(extractTargetWord('Spell ---'), null);
  assert.equal(extractTargetWord('How do you spell --'), null);
  assert.equal(extractTargetWord("Spell ''"), null);
  assert.equal(extractTargetWord('How do you spell -- chicken'), 'chicken');
  assert.equal(extractTargetWord('cat is spelled C, A, T'), null);
  assert.equal(extractTargetWord('C, A, T spells cat'), null);
  assert.equal(extractTargetWord(''), null);
});

// 2. Syllable splitting
test('splitWordSyllables: preserves single-syllable silent-e, -es, and -ed words', () => {
  assert.deepEqual(splitWordSyllables('cake'), ['cake']);
  assert.deepEqual(splitWordSyllables('cakes'), ['cakes']);
  assert.deepEqual(splitWordSyllables('smile'), ['smile']);
  assert.deepEqual(splitWordSyllables('smiles'), ['smiles']);
  assert.deepEqual(splitWordSyllables('whales'), ['whales']);
  assert.deepEqual(splitWordSyllables('snake'), ['snake']);
  assert.deepEqual(splitWordSyllables('bike'), ['bike']);
  assert.deepEqual(splitWordSyllables('house'), ['house']);
  assert.deepEqual(splitWordSyllables('walked'), ['walked']);
  assert.deepEqual(splitWordSyllables('cat'), ['cat']);
});

test('splitWordSyllables: accurately splits consonant+les plurals, hiatus vowels, and dictionary plurals', () => {
  assert.deepEqual(splitWordSyllables('apples'), ['ap', 'ples']);
  assert.deepEqual(splitWordSyllables('tables'), ['ta', 'bles']);
  assert.deepEqual(splitWordSyllables('candles'), ['can', 'dles']);
  assert.deepEqual(splitWordSyllables('turtles'), ['tur', 'tles']);
  assert.deepEqual(splitWordSyllables('bicycles'), ['bi', 'cy', 'cles']);
  assert.deepEqual(splitWordSyllables('pickles'), ['pick', 'les']);
  assert.deepEqual(splitWordSyllables('bananas'), ['ba', 'nan', 'as']);
  assert.deepEqual(splitWordSyllables('elephants'), ['el', 'e', 'phants']);
  assert.deepEqual(splitWordSyllables('butterflies'), ['but', 'ter', 'flies']);
  assert.equal(splitWordSyllables('houses').length, 2);
  assert.equal(splitWordSyllables('oranges').length, 3);

  assert.deepEqual(splitWordSyllables('quiet'), ['qui', 'et']);
  assert.deepEqual(splitWordSyllables('poem'), ['po', 'em']);
  assert.deepEqual(splitWordSyllables('poet'), ['po', 'et']);
  assert.deepEqual(splitWordSyllables('create'), ['cre', 'ate']);
  assert.deepEqual(splitWordSyllables('idea'), ['i', 'de', 'a']);
  assert.deepEqual(splitWordSyllables('giant'), ['gi', 'ant']);
  assert.deepEqual(splitWordSyllables('video'), ['vid', 'e', 'o']);
  assert.deepEqual(splitWordSyllables('radio'), ['ra', 'di', 'o']);
  assert.deepEqual(splitWordSyllables('museum'), ['mu', 'se', 'um']);
  assert.deepEqual(splitWordSyllables('dinosaur'), ['di', 'no', 'saur']);
  assert.deepEqual(splitWordSyllables('butterfly'), ['but', 'ter', 'fly']);
  assert.deepEqual(splitWordSyllables('strawberry'), ['straw', 'ber', 'ry']);
  assert.deepEqual(splitWordSyllables('violin'), ['vi', 'o', 'lin']);

  // Sibilant -ch/-sh/-x plurals, -tion/-cial suffixes, silent-e suffixes, and hyphenated compounds
  assert.deepEqual(splitWordSyllables('wishes'), ['wish', 'es']);
  assert.deepEqual(splitWordSyllables('dishes'), ['dish', 'es']);
  assert.deepEqual(splitWordSyllables('watches'), ['watch', 'es']);
  assert.deepEqual(splitWordSyllables('benches'), ['bench', 'es']);
  assert.deepEqual(splitWordSyllables('kitchen'), ['kitch', 'en']);
  assert.deepEqual(splitWordSyllables('sunshine'), ['sun', 'shine']);
  assert.deepEqual(splitWordSyllables('cushion'), ['cu', 'shion']);
  assert.deepEqual(splitWordSyllables('peaches'), ['peach', 'es']);
  assert.deepEqual(splitWordSyllables('boxes'), ['box', 'es']);
  assert.deepEqual(splitWordSyllables('foxes'), ['fox', 'es']);
  assert.deepEqual(splitWordSyllables('action'), ['ac', 'tion']);
  assert.deepEqual(splitWordSyllables('station'), ['sta', 'tion']);
  assert.deepEqual(splitWordSyllables('vacation'), ['va', 'ca', 'tion']);
  assert.deepEqual(splitWordSyllables('question'), ['ques', 'tion']);
  assert.deepEqual(splitWordSyllables('special'), ['spe', 'cial']);
  assert.deepEqual(splitWordSyllables('careful'), ['care', 'ful']);
  assert.deepEqual(splitWordSyllables('lonely'), ['lone', 'ly']);
  assert.deepEqual(splitWordSyllables('hedgehog'), ['hedge', 'hog']);
  assert.deepEqual(splitWordSyllables('fireworks'), ['fire', 'works']);
  assert.deepEqual(splitWordSyllables('oranges'), ['or', 'an', 'ges']);
  assert.deepEqual(splitWordSyllables('ice-cream'), ['ice', 'cream']);
  assert.deepEqual(splitWordSyllables('merry-go-round'), ['mer', 'ry', 'go', 'round']);
});

test('splitWordSyllables: accurately splits digraphs, consonant+le, double consonants, and dictionary words', () => {
  assert.equal(getSyllables('wonderful'), 'won · der · ful');
  assert.equal(getSyllables('chicken'), 'chick · en');
  assert.equal(getSyllables('mother'), 'moth · er');
  assert.equal(getSyllables('father'), 'fa · ther');
  assert.equal(getSyllables('teacher'), 'teach · er');
  assert.equal(getSyllables('San Francisco'), 'San · Fran · cis · co');
  assert.deepEqual(splitWordSyllables('table'), ['ta', 'ble']);
  assert.deepEqual(splitWordSyllables('candle'), ['can', 'dle']);
  assert.deepEqual(splitWordSyllables('wanted'), ['wan', 'ted']);
  assert.deepEqual(splitWordSyllables('kitten'), ['kit', 'ten']);
  assert.deepEqual(splitWordSyllables('pocket'), ['pock', 'et']);
  assert.deepEqual(splitWordSyllables('rocket'), ['rock', 'et']);
});

// 3. Icon relevance, plural singularization & instant starter cache peek
test('singularizeWord handles regular, -ies, -ves, -oes, sibilants, and irregular plurals', () => {
  assert.equal(singularizeWord('apples'), 'apple');
  assert.equal(singularizeWord('butterflies'), 'butterfly');
  assert.equal(singularizeWord('cookies'), 'cookie');
  assert.equal(singularizeWord('movies'), 'movie');
  assert.equal(singularizeWord('leaves'), 'leaf');
  assert.equal(singularizeWord('wolves'), 'wolf');
  assert.equal(singularizeWord('knives'), 'knife');
  assert.equal(singularizeWord('tomatoes'), 'tomato');
  assert.equal(singularizeWord('potatoes'), 'potato');
  assert.equal(singularizeWord('houses'), 'house');
  assert.equal(singularizeWord('horses'), 'horse');
  assert.equal(singularizeWord('buses'), 'bus');
  assert.equal(singularizeWord('glasses'), 'glass');
  assert.equal(singularizeWord('boxes'), 'box');
  assert.equal(singularizeWord('mice'), 'mouse');
  assert.equal(singularizeWord('teeth'), 'tooth');
  assert.equal(singularizeWord('children'), 'child');
  assert.equal(singularizeWord('princess'), 'princess');
  assert.equal(singularizeWord('octopus'), 'octopus');
  assert.equal(singularizeWord('rhinoceros'), 'rhinoceros');
  assert.equal(singularizeWord('bus'), 'bus');
});

test('pickRelevantOutlineIcon rejects unrelated substring matches and UI clutter', () => {
  assert.equal(pickRelevantOutlineIcon(['tabler:thermometer', 'lucide:theater'], 'the'), null);
  assert.equal(pickRelevantOutlineIcon(['tabler:forklift', 'tabler:format'], 'for'), null);
  assert.equal(pickRelevantOutlineIcon(['tabler:category', 'lucide:cat-off', 'lucide:cat'], 'cat'),
    'https://api.iconify.design/lucide/cat.svg?color=%231d1a16');
  assert.equal(pickRelevantOutlineIcon(['tabler:brand-apple', 'lucide:apple'], 'apples'),
    'https://api.iconify.design/lucide/apple.svg?color=%231d1a16');
  assert.equal(pickRelevantOutlineIcon(['lucide:ice-cream-cone', 'lucide:ice-cream'], 'ice cream'),
    'https://api.iconify.design/lucide/ice-cream.svg?color=%231d1a16');
});

test('peekCachedMedia instantaneously resolves self-hosted local starter SVGs and their plurals', () => {
  const apple = peekCachedMedia('apples');
  assert.ok(apple && apple.iconUrl.startsWith('data:image/svg+xml;charset=utf-8,'));
  const butterfly = peekCachedMedia('butterflies');
  assert.ok(butterfly && butterfly.iconUrl.startsWith('data:image/svg+xml;charset=utf-8,'));
  assert.equal(peekCachedMedia('xylophone'), null);
});

// 4. Audio DSP & SpeechEngine lock lifecycle
test('flattenFloat32Arrays, resampleTo16k, flattenAndResampleTo16k, and formatSpokenLetter', () => {
  const flat = flattenFloat32Arrays([new Float32Array([1, 2]), new Float32Array([3, 4, 5])]);
  assert.deepEqual(Array.from(flat), [1, 2, 3, 4, 5]);

  const orig = new Float32Array(48000);
  for (let i = 0; i < orig.length; i++) orig[i] = Math.sin(i * 0.01);
  const resampled = resampleTo16k(orig, 48000);
  assert.equal(resampled.length, 16000);

  // Fused single-pass chunked resampling must match two-pass flatten + resample
  const chunks = [orig.subarray(0, 12000), orig.subarray(12000, 31000), orig.subarray(31000, 48000)];
  const fused = flattenAndResampleTo16k(chunks, 48000);
  assert.equal(fused.length, 16000);
  let maxErr = 0;
  for (let i = 0; i < fused.length; i++) {
    maxErr = Math.max(maxErr, Math.abs(fused[i] - resampled[i]));
  }
  assert.ok(maxErr < 1e-5, `Fused 48kHz resampler diverged by ${maxErr}`);

  assert.equal(formatSpokenLetter('a'), 'A.');
  assert.equal(formatSpokenLetter('Z'), 'Z.');
});

test('SpeechEngine playback lock token invalidates stale locks cleanly', () => {
  const engine = new SpeechEngine();
  const t1 = engine.acquireLock();
  assert.equal(engine.isSpeaking, true);
  assert.equal(engine.isTokenCurrent(t1), true);

  const t2 = engine.acquireLock();
  assert.equal(engine.isTokenCurrent(t1), false);
  assert.equal(engine.isTokenCurrent(t2), true);

  // Stale release must be ignored
  engine.releaseLock(t1);
  assert.equal(engine.isSpeaking, true);
  engine.cancelSpeech();
  assert.equal(engine.isSpeaking, false);
});

test('isWhisperHallucination filters silence artifacts', () => {
  assert.equal(isWhisperHallucination(''), true);
  assert.equal(isWhisperHallucination('Thank you.'), true);
  assert.equal(isWhisperHallucination('[BLANK_AUDIO]'), true);
  assert.equal(isWhisperHallucination('(music)'), true);
  assert.equal(isWhisperHallucination('How do you spell cat?'), false);
});

// 5. Mascot SVG & Phonics coverage
test('renderMascotSvg generates valid static SVGs for all 3 states without emojis', () => {
  for (const state of ['listening', 'retry', 'muted']) {
    const svg = renderMascotSvg(state);
    assert.ok(svg.startsWith('<svg') && svg.endsWith('</svg>'));
    assert.ok(!/[\u{1F300}-\u{1FAFF}]/u.test(svg));
  }
});

test('PHONICS_SOUNDS covers all 26 letters and 10 digits', () => {
  for (const ch of 'abcdefghijklmnopqrstuvwxyz0123456789') {
    assert.ok(typeof PHONICS_SOUNDS[ch] === 'string' && PHONICS_SOUNDS[ch].length > 0, `Missing phonics for ${ch}`);
  }
});

// 6. Self-hosted local SVG bundle & SW v12 zero-CDN-burst precache
test('sw.js precaches all static modules including starter-icons.js with zero Iconify activation burst', () => {
  const swSource = readFileSync(resolve(rootDir, 'sw.js'), 'utf8');
  for (const mod of ['styles.css', 'js/app.js', 'js/mascot.js', 'js/media.js', 'js/starter-icons.js', 'js/speech-engine.js', 'js/syllables.js', 'js/vad-worklet.js', 'js/whisper-worker.js']) {
    assert.ok(swSource.includes(mod), `sw.js missing static asset: ${mod}`);
  }
  assert.ok(!swSource.includes('warmStarterIcons'), 'sw.js must not burst-fetch Iconify on activation');
  assert.ok(BUNDLED_ICON_KEYS.length >= 90, `Expected >= 90 bundled SVGs, got ${BUNDLED_ICON_KEYS.length}`);
  for (const key of BUNDLED_ICON_KEYS) {
    const uri = getBundledIconUri(key);
    assert.ok(uri && uri.startsWith('data:image/svg+xml;charset=utf-8,'), `Invalid bundled SVG URI for ${key}`);
  }
  for (const group of PICTURE_CATALOG) {
    for (const item of group.items) {
      assert.ok(item.url.startsWith('data:image/svg+xml;charset=utf-8,'), `Catalog item ${item.word} must be self-hosted`);
    }
  }
  const starterEntries = Object.entries(OFFLINE_STARTER_ICONS);
  assert.ok(starterEntries.length >= 90, `Expected >= 90 offline starter icon mappings, got ${starterEntries.length}`);
  for (const [word, url] of starterEntries) {
    assert.ok(url.startsWith('data:image/svg+xml;charset=utf-8,'), `Starter icon ${word} must be self-hosted`);
  }
});

// 7. Whisper mic error recovery & concurrent getUserMedia deduplication
await (async () => {
  let blockedCount = 0;
  const engineFail = new SpeechEngine({
    onMicBlocked: () => {
      blockedCount++;
    }
  });
  engineFail.useWhisper = true;
  engineFail.whisperReady = true;
  // Without browser AudioContext / mediaDevices, startWhisperMic must reset isEnabled = false
  await engineFail.startWhisperMic();
  assert.equal(engineFail.isEnabled, false);
  assert.equal(blockedCount, 1);

  // Concurrent startWhisperMic calls must share one getUserMedia invocation
  let gumCalls = 0;
  const prevWindow = globalThis.window;
  const prevNavigator = globalThis.navigator;
  try {
    globalThis.window = {
      AudioContext: class {
        constructor() {
          this.state = 'running';
          this.destination = {};
        }
        createMediaStreamSource() {
          return { connect() {} };
        }
        createGain() {
          return { gain: { value: 1 }, connect() {} };
        }
        createScriptProcessor() {
          return { connect() {}, onaudioprocess: null };
        }
      }
    };
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        mediaDevices: {
          async getUserMedia() {
            gumCalls++;
            await new Promise((r) => setTimeout(r, 20));
            return { getTracks: () => [{ stop() {} }] };
          }
        }
      }
    });

    let listeningNotifications = 0;
    const engineDedup = new SpeechEngine({
      onListeningState: (s) => {
        if (s === 'listening') listeningNotifications++;
      }
    });
    engineDedup.useWhisper = true;
    engineDedup.whisperReady = true;

    await Promise.all([engineDedup.startWhisperMic(), engineDedup.startWhisperMic()]);
    assert.equal(gumCalls, 1, 'Concurrent startWhisperMic calls must not open duplicate streams');
    assert.equal(listeningNotifications, 1);
  } finally {
    globalThis.window = prevWindow;
    if (prevNavigator === undefined) {
      delete globalThis.navigator;
    } else {
      Object.defineProperty(globalThis, 'navigator', { configurable: true, value: prevNavigator });
    }
  }
  passed++;
})();

// 8. cancelSpeech({ resumeListening: true }), preferred voice override, & remote TTS chunking
await (async () => {
  let resumed = 0;
  const eng = new SpeechEngine({
    onListeningState: (s) => {
      if (s === 'listening') resumed++;
    }
  });
  eng.useWhisper = true;
  eng.whisperReady = true;
  eng.micGraphReady = true;
  eng.micAudioCtx = {
    state: 'running',
    suspend: async () => {
      eng.micAudioCtx.state = 'suspended';
    },
    resume: async () => {
      eng.micAudioCtx.state = 'running';
    }
  };
  eng.acquireLock();
  assert.equal(eng.micAudioCtx.state, 'suspended');
  eng.cancelSpeech({ resumeListening: true });
  await new Promise((r) => setTimeout(r, 220));
  assert.equal(eng.micAudioCtx.state, 'running', 'cancelSpeech({ resumeListening: true }) must resume mic');
  assert.equal(resumed, 1);

  // Preferred voice selection & remote TTS punctuation / chunking check
  eng.voices = [
    { name: 'Google US English', voiceURI: 'google-us', lang: 'en-US', localService: false },
    { name: 'Samantha', voiceURI: 'samantha-local', lang: 'en-US', localService: true }
  ];
  assert.equal(eng.getBestVoice().voiceURI, 'samantha-local');
  eng.setPreferredVoice('google-us');
  assert.equal(eng.getBestVoice().voiceURI, 'google-us');

  const capturedSteps = [];
  eng.runUtteranceQueue = (steps) => {
    capturedSteps.push(...steps);
    return 1;
  };
  eng.speakWord("don't");
  assert.ok(!capturedSteps[0].text.includes("' is"), 'Remote spelling must not spell literal apostrophe');
  assert.ok(capturedSteps[0].text.includes('D, O, N, T'), 'Remote spelling must spell clean letters');

  capturedSteps.length = 0;
  eng.speakWord('Madison Square Garden', { rate: 0.72 });
  assert.ok(capturedSteps.length >= 4, 'Long remote phrases must be chunked to avoid 15s cutoff');
  passed++;
})();

// 9. Synchronous on-device profanity filter & phonics guide
test('checkIsProfane is synchronous, catches leetspeak/repeats, and avoids Scunthorpe false positives', () => {
  assert.equal(checkIsProfane('poop'), true);
  assert.equal(checkIsProfane('big fart'), true);
  assert.equal(checkIsProfane('sh1t'), true);
  assert.equal(checkIsProfane('fuuuuck'), true);
  assert.equal(checkIsProfane('shiiiit'), true);
  assert.equal(checkIsProfane('p00p'), true);
  // Common children's words that contain substrings of profane words must NEVER false-positive
  for (const safe of ['grass', 'class', 'hello', 'shell', 'butterfly', 'grape', 'peacock', 'raccoon', 'scrap', 'cocktail', 'assassin']) {
    assert.equal(checkIsProfane(safe), false, `False positive on safe word: ${safe}`);
  }
  const t0 = performance.now();
  for (let i = 0; i < 1000; i++) checkIsProfane('butterfly');
  const elapsed = performance.now() - t0;
  assert.ok(elapsed < 50, `Expected <50ms for 1000 profanity checks, took ${elapsed.toFixed(2)}ms`);

  assert.equal(getPhonicsGuide('cat'), 'kuh · ah · tuh');
  assert.equal(getPhonicsGuide(''), '');
});

// 10. Unslop, Gear dialog consolidation, milkweed.app palette, ARIA, privacy & SW v11 invariants
test('HTML, CSS, JS, and SW uphold zero-external-tracking, milkweed palette, vintage print, and v11 cache', () => {
  const html = readFileSync(resolve(rootDir, 'index.html'), 'utf8');
  const css = readFileSync(resolve(rootDir, 'styles.css'), 'utf8');
  const appJs = readFileSync(resolve(rootDir, 'js/app.js'), 'utf8');
  const swJs = readFileSync(resolve(rootDir, 'sw.js'), 'utf8');
  const syllablesJs = readFileSync(resolve(rootDir, 'js/syllables.js'), 'utf8');
  const mediaJs = readFileSync(resolve(rootDir, 'js/media.js'), 'utf8');
  const manifest = readFileSync(resolve(rootDir, 'manifest.json'), 'utf8');
  const iconSvg = readFileSync(resolve(rootDir, 'icon.svg'), 'utf8');

  const htmlWithoutLibleft = html.replace(/<div class="libleft">[\s\S]*?<\/div>/, '');
  assert.ok(!/[\u{1F300}-\u{1FAFF}]/u.test(htmlWithoutLibleft), 'index.html controls should not contain raw emojis');
  assert.ok(html.includes('👨‍💻 <a href="https://cwmoriarty.com">cwmoriarty.com</a>'), 'libleft must match cwmoriarty ecosystem signature');
  assert.ok(html.includes('class="libleft-updated"') && html.includes('github.com/cwmoriarty/speak-n-spell/commit/'), 'libleft must link Updated timestamp to GitHub commit');
  assert.ok(!/transition\s*:\s*all\b/.test(css), 'styles.css should not use transition: all');
  assert.ok(!/transition[^;]*\b(?:width|height)\b/.test(css), 'styles.css must animate transform/opacity, never width/height');
  assert.ok(css.includes('#2d6a4f') && css.includes('#74c69d'), 'styles.css must use milkweed.app light & dark accents');
  assert.ok(!css.includes('#236038') && !html.includes('#236038') && !manifest.includes('#236038') && !iconSvg.includes('#236038'), 'Legacy accent #236038 must be replaced everywhere');
  assert.ok(html.includes('id="settingsBtn"') && html.includes('id="settingsDialog"'), 'All config must sit behind gear settings dialog');
  assert.ok(html.includes('id="spellingListInput"') && html.includes('id="listNav"'), 'Weekly spelling list controls must exist');
  assert.ok(html.includes('id="copyListLinkBtn"') && html.includes('id="printListBtn"'), 'Shareable list link & weekly list print controls must exist');
  assert.ok(html.includes('id="linksGroup"'), 'Kid-lock external links control must exist in Settings');
  assert.ok(html.includes('property="og:title"') && html.includes('property="og:image"'), 'index.html must include OpenGraph metadata for shared list links');
  assert.ok(manifest.includes('"#f4efe4"'), 'manifest.json background_color must match vintage cardstock #f4efe4');
  assert.ok(html.includes('class="settings-details"'), 'Settings must include Privacy & credits disclosure');
  assert.ok(html.includes('closedby="any"'), 'Modal dialogs must declare closedby="any"');
  assert.ok(!html.includes('id="reloadBtn"') && !appJs.includes('beforeunload'), 'Bloated reload button & beforeunload popup must be removed');
  assert.ok(!appJs.includes(".src = ''"), 'Images must use removeAttribute("src") instead of empty string');
  assert.ok(!appJs.includes("card.setAttribute('role', 'button')"), 'Picture cards must not nest interactive buttons');
  assert.ok(swJs.includes('speak-n-spell-static-v12'), 'sw.js must bump static cache version to v12');
  assert.ok(swJs.includes('speak-n-spell-media-v1'), 'sw.js must decouple persistent media cache from static cache');
  assert.ok(swJs.includes('ignoreSearch: true'), 'sw.js offline fallback should ignore search params');
  assert.ok(!swJs.includes('await cache.put('), 'sw.js must use non-blocking event.waitUntil for cache writes');
  assert.ok(!swJs.includes("hostname.includes('iconify.design')"), 'sw.js must use strict hostname validation, not .includes()');
  assert.ok(!swJs.includes('wikimedia.org'), 'sw.js must only cache drawable Iconify line art, not Wikimedia photos');
  assert.ok(!mediaJs.includes('thumbnailUrl'), 'js/media.js must not render unmoderated Wikipedia photo thumbnails');
  assert.ok(!html.includes('fonts.googleapis.com') && !html.includes('fonts.gstatic.com'), 'Zero external font requests (zero GDPR IP logging, 0ms font FCP)');
  assert.ok(!html.includes('vector.profanity.dev') && !syllablesJs.includes('vector.profanity.dev'), 'Profanity filtering must run 100% on-device without external API calls');
  assert.ok(html.includes('http-equiv="Content-Security-Policy"'), 'index.html must include a CSP meta tag');
  assert.ok(html.includes('name="referrer" content="no-referrer"'), 'index.html must set no-referrer policy');
  assert.ok(!html.includes('onload='), 'index.html must not contain inline event handlers blocked by strict CSP');
  assert.ok(html.includes('<dialog id="loadingOverlay"') && html.includes('id="dismissLoadingBtn"'), 'Whisper loading overlay must be a native dismissible dialog');
  assert.ok(html.includes('class="list-nav-sep"'), 'list-nav must separate Next from Exit button');
  assert.ok(!appJs.includes("currentWord !== 'wonderful'"), 'Bootstrap must not fire unnecessary resolveWordMedia calls for initial word');
  assert.ok(/Updated<\/span><span class="tabular">\d{4}-\d{2}-\d{2} \d{2}:\d{2} (?:EST|EDT)<\/span>/.test(html), 'libleft Updated stamp must be in Eastern TZ');
});

test('isSafeHttpsUrl rejects non-https schemes and spoofed inputs', () => {
  assert.equal(isSafeHttpsUrl('https://en.wikipedia.org/wiki/Apple'), true);
  assert.equal(isSafeHttpsUrl('https://upload.wikimedia.org/wikipedia/commons/a.png'), true);
  assert.equal(isSafeHttpsUrl('http://en.wikipedia.org/wiki/Apple'), false);
  assert.equal(isSafeHttpsUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpsUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeHttpsUrl(''), false);
  assert.equal(isSafeHttpsUrl(null), false);
});

test('SpeechEngine.dismissWhisperInit terminates pending worker and disables voice', () => {
  let terminated = false;
  const eng = new SpeechEngine();
  eng.useWhisper = true;
  eng.whisperInitStarted = true;
  eng.whisperReady = false;
  eng.isTranscribing = true;
  eng.whisperWorker = {
    terminate() {
      terminated = true;
    }
  };
  eng.dismissWhisperInit();
  assert.equal(terminated, true);
  assert.equal(eng.whisperWorker, null);
  assert.equal(eng.whisperInitStarted, false);
  assert.equal(eng.isTranscribing, false);
  assert.equal(eng.isEnabled, false);
});

test('parseSpellingList trims, deduplicates, filters punctuation, and caps at 30 words', () => {
  assert.deepEqual(
    parseSpellingList('apple, Banana\nAPPLE, ---, ice-cream\n\n  turtle  '),
    ['apple', 'Banana', 'ice-cream', 'turtle']
  );
  const big = Array.from({ length: 40 }, (_, i) => `word${i}`).join('\n');
  assert.equal(parseSpellingList(big).length, 30);
});

test('SpeechEngine invalidates stale Whisper request IDs on acquireLock and ignores empty tokens', () => {
  const eng = new SpeechEngine();
  const reqBefore = eng.transcribeReqId;
  eng.isTranscribing = true;
  const tok = eng.acquireLock();
  assert.equal(eng.transcribeReqId, reqBefore + 1);
  assert.equal(eng.isTranscribing, false);

  let queued = 0;
  eng.runUtteranceQueue = () => {
    queued++;
    return tok;
  };
  eng.speakWord('---', { token: tok });
  assert.equal(queued, 0, 'speakWord must not queue utterances for punctuation-only input');
  eng.cancelSpeech();
});

await (async () => {
  const prevNav = globalThis.navigator;
  try {
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { onLine: false }
    });
    const offlineMedia = await resolveWordMedia('apple');
    assert.ok(offlineMedia.iconUrl && offlineMedia.iconUrl.startsWith('data:image/svg+xml;charset=utf-8,'));
    assert.equal(offlineMedia.serviceName, 'Wikipedia');
    const kidLocked = await resolveWordMedia('butterfly', undefined, { skipReference: true });
    assert.ok(kidLocked.iconUrl && kidLocked.iconUrl.startsWith('data:image/svg+xml;charset=utf-8,'));
    assert.equal(kidLocked.referenceUrl, '');
    assert.equal(peekCachedMedia('xylophone-offline-test'), null);
    const offlineUnknown = await resolveWordMedia('xylophone-offline-test');
    assert.equal(offlineUnknown.serviceName, 'Wikipedia');
    assert.equal(peekCachedMedia('xylophone-offline-test'), null, 'Offline lookup must not poison mediaCache');
  } finally {
    if (prevNav === undefined) delete globalThis.navigator;
    else Object.defineProperty(globalThis, 'navigator', { configurable: true, value: prevNav });
  }
  passed++;
})();

console.log(`All ${passed} test suites passed.`);
