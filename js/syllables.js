// Syllables, phonics, transcript extraction, and kid-safe word filtering

export const PHONICS_SOUNDS = Object.freeze({
  a: 'ah', b: 'buh', c: 'kuh', d: 'duh', e: 'eh', f: 'fff', g: 'guh', h: 'huh',
  i: 'ih', j: 'juh', k: 'kuh', l: 'ull', m: 'mmm', n: 'nnn', o: 'aw', p: 'puh',
  q: 'kwuh', r: 'rrr', s: 'sss', t: 'tuh', u: 'uh', v: 'vvv', w: 'wuh', x: 'ks',
  y: 'yuh', z: 'zzz',
  '0': 'zero', '1': 'one', '2': 'two', '3': 'three', '4': 'four',
  '5': 'five', '6': 'six', '7': 'seven', '8': 'eight', '9': 'nine'
});

export const CUSTOM_PRONUNCIATIONS = Object.freeze({
  eva: 'aoife',
  megan: 'meaghan'
});

export const SYLLABLE_DICT = Object.freeze({
  'banana': ['ba', 'nan', 'a'],
  'elephant': ['el', 'e', 'phant'],
  'chocolate': ['choc', 'o', 'late'],
  'san francisco': ['San', 'Fran', 'cis', 'co'],
  'madison square garden': ['Mad', 'i', 'son', 'Square', 'Gar', 'den'],
  'new york': ['New', 'York'],
  'orange': ['or', 'ange'],
  'oranges': ['or', 'an', 'ges'],
  'hedgehog': ['hedge', 'hog'],
  'fireworks': ['fire', 'works'],
  'zebra': ['ze', 'bra'],
  'crocodile': ['croc', 'o', 'dile'],
  'hippopotamus': ['hip', 'po', 'pot', 'a', 'mus'],
  'rhinoceros': ['rhi', 'noc', 'er', 'os'],
  'caterpillar': ['cat', 'er', 'pil', 'lar'],
  'watermelon': ['wa', 'ter', 'mel', 'on'],
  'pineapple': ['pine', 'ap', 'ple'],
  'lemon': ['lem', 'on'],
  'melon': ['mel', 'on'],
  'vegetable': ['veg', 'e', 'ta', 'ble'],
  'spaghetti': ['spa', 'ghet', 'ti'],
  'macaroni': ['mac', 'a', 'ro', 'ni'],
  'koala': ['ko', 'a', 'la'],
  'dragon': ['drag', 'on'],
  'planet': ['plan', 'et'],
  'notebook': ['note', 'book'],
  'helicopter': ['hel', 'i', 'cop', 'ter'],
  'firefighter': ['fire', 'fight', 'er'],
  'piano': ['pi', 'an', 'o'],
  'family': ['fam', 'i', 'ly'],
  'mother': ['moth', 'er'],
  'brother': ['broth', 'er'],
  'grandmother': ['grand', 'moth', 'er'],
  'teacher': ['teach', 'er'],
  'library': ['li', 'brar', 'y'],
  'science': ['sci', 'ence'],
  'favorite': ['fa', 'vor', 'ite'],
  'animal': ['an', 'i', 'mal'],
  'together': ['to', 'geth', 'er'],
  'imagine': ['i', 'mag', 'ine'],
  'calendar': ['cal', 'en', 'dar'],
  'celebrate': ['cel', 'e', 'brate'],
  'cookie': ['cook', 'ie'],
  'sandwich': ['sand', 'wich'],
  'people': ['peo', 'ple'],
  'every': ['ev', 'ery'],
  'different': ['dif', 'fer', 'ent'],
  'quiet': ['qui', 'et'],
  'poem': ['po', 'em'],
  'poet': ['po', 'et'],
  'create': ['cre', 'ate'],
  'idea': ['i', 'de', 'a'],
  'diet': ['di', 'et'],
  'client': ['cli', 'ent'],
  'video': ['vid', 'e', 'o'],
  'patio': ['pat', 'i', 'o'],
  'museum': ['mu', 'se', 'um'],
  'fluid': ['flu', 'id'],
  'ruin': ['ru', 'in'],
  'aoife': ['Aoife'],
  'meaghan': ['Meagh', 'an']
});

const VALID_ONSETS = new Set([
  'b', 'c', 'd', 'f', 'g', 'h', 'j', 'k', 'l', 'm', 'n', 'p', 'q', 'r', 's', 't', 'v', 'w', 'x', 'y', 'z',
  'bl', 'br', 'ch', 'cl', 'cr', 'dr', 'dw', 'fl', 'fr', 'gh', 'gl', 'gn', 'gr', 'kn',
  'ph', 'pl', 'pr', 'qu', 'rh', 'sc', 'sh', 'sk', 'sl', 'sm', 'sn', 'sp', 'st', 'sw',
  'th', 'tr', 'tw', 'wh', 'wr',
  'chr', 'phr', 'sch', 'scr', 'shr', 'spl', 'spr', 'squ', 'str', 'thr'
]);

const VOWEL_TEAMS = /^(?:eau|iou|ai|au|aw|ay|ea|ee|ei|eu|ew|ey|ie|oa|oe|oi|oo|ou|ow|oy|ue|ui)/i;

function isVowelChar(ch) {
  return /[aeiouy]/i.test(ch);
}

/**
 * Find contiguous vowel nuclei indices [start, end) in a lowercase word.
 * Treats vowel teams as a single nucleus and excludes silent trailing -e / -ed.
 */
function findVowelNuclei(lower) {
  const nuclei = [];
  let i = 0;

  // Treat leading 'y' (e.g. "yellow", "yes") as consonant
  while (i < lower.length) {
    const ch = lower[i];
    const isYConsonant = ch === 'y' && (i === 0 || isVowelChar(lower[i + 1] || ''));
    // 'qu' treats 'u' as part of consonant cluster before another vowel
    if (ch === 'q' && lower[i + 1] === 'u' && isVowelChar(lower[i + 2] || '')) {
      i += 2;
      continue;
    }

    if (isVowelChar(ch) && !isYConsonant) {
      const rest = lower.slice(i);
      // Keep 'io' / 'ia' unified in -tion/-sion/-shion/-cial/-tial suffixes ("ac-tion", "cu-shion", "spe-cial")
      if (
        (ch === 'i' && (rest[1] === 'o' || rest[1] === 'a')) &&
        i >= 2 &&
        /[stcgh]/.test(lower[i - 1]) &&
        /^(?:io|ia)(?:n|ns|l|ls|ly)$/.test(rest)
      ) {
        nuclei.push({ start: i, end: i + 2 });
        i += 2;
        continue;
      }
      const team = rest.match(VOWEL_TEAMS);
      const len = team ? team[0].length : 1;
      nuclei.push({ start: i, end: i + len });
      i += len;
    } else {
      i++;
    }
  }

  // Drop internal silent 'e' before consonant suffixes (-ful, -less, -ness, -ment, -ly)
  // e.g. "careful" -> "care-ful", "lonely" -> "lone-ly", "excitement" -> "ex-cite-ment"
  const suffixMatch = lower.match(/(ful|less|ness|ments?|ly)$/);
  if (suffixMatch && nuclei.length > 2) {
    const eIdx = lower.length - suffixMatch[0].length - 1;
    if (
      eIdx >= 2 &&
      lower[eIdx] === 'e' &&
      !isVowelChar(lower[eIdx - 1]) &&
      !(lower[eIdx - 1] === 'l' && !isVowelChar(lower[eIdx - 2]))
    ) {
      const silentPos = nuclei.findIndex((n) => n.start === eIdx && n.end === eIdx + 1);
      if (silentPos > 0) {
        nuclei.splice(silentPos, 1);
      }
    }
  }

  // Handle silent final 'e' (unless consonant + 'le' like "table", "apple", "little")
  if (nuclei.length > 1) {
    const last = nuclei[nuclei.length - 1];
    if (last.start === lower.length - 1 && lower[last.start] === 'e') {
      const isConsonantLe =
        lower.length >= 3 &&
        lower[lower.length - 2] === 'l' &&
        !isVowelChar(lower[lower.length - 3]);
      if (!isConsonantLe) {
        nuclei.pop();
      }
    } else if (
      // Silent '-ed' ending unless preceded by 't' or 'd' (e.g. "walked" vs "wanted")
      last.start === lower.length - 2 &&
      lower.endsWith('ed') &&
      lower.length >= 4 &&
      !/[td]$/.test(lower.slice(0, -2))
    ) {
      nuclei.pop();
    } else if (
      // Silent '-es' plural after silent e (e.g. "cakes", "smiles"; sibilants "wishes", "watches", "houses", "pages" keep syllable)
      last.start === lower.length - 2 &&
      lower.endsWith('es') &&
      lower.length >= 4 &&
      !/(?:s|x|z|ch|sh)$/.test(lower.slice(0, -2)) &&
      !/(?:ge|ce|se|ze)$/.test(lower.slice(0, -1))
    ) {
      const isConsonantLes =
        lower.length >= 4 &&
        lower[lower.length - 3] === 'l' &&
        !isVowelChar(lower[lower.length - 4]);
      if (!isConsonantLes) {
        nuclei.pop();
      }
    }
  }

  return nuclei;
}

export function splitWordSyllables(word) {
  if (!word) return [];
  const trimmed = word.trim();
  const lower = trimmed.toLowerCase();

  if (SYLLABLE_DICT[lower]) {
    return [...SYLLABLE_DICT[lower]];
  }

  // Plural stem lookup in SYLLABLE_DICT (e.g. "bananas", "apples", "butterflies")
  if (lower.length >= 4 && lower.endsWith('ies')) {
    const stemY = `${lower.slice(0, -3)}y`;
    const base = SYLLABLE_DICT[stemY];
    if (base && base[base.length - 1].endsWith('y')) {
      const copy = [...base];
      copy[copy.length - 1] = `${copy[copy.length - 1].slice(0, -1)}ies`;
      return copy;
    }
  } else if (
    lower.length >= 4 &&
    lower.endsWith('s') &&
    !/(?:s|x|z|ch|sh|ce|ge|se)s$/.test(lower)
  ) {
    const base = SYLLABLE_DICT[lower.slice(0, -1)];
    if (base) {
      const copy = [...base];
      copy[copy.length - 1] = `${copy[copy.length - 1]}s`;
      return copy;
    }
  }

  // Hyphenated compounds: split each sub-word cleanly (e.g. "merry-go-round" -> ['mer', 'ry', 'go', 'round'])
  if (trimmed.includes('-') && /^[a-z]+(?:-[a-z]+)+$/i.test(trimmed)) {
    const subParts = [];
    for (const seg of trimmed.split('-')) {
      subParts.push(...splitWordSyllables(seg));
    }
    return subParts;
  }

  // Short words, numbers, or contractions stay intact unless clearly multi-syllable
  if (lower.length <= 3 || /[^a-z]/i.test(lower)) {
    return [trimmed];
  }

  const nuclei = findVowelNuclei(lower);
  if (nuclei.length <= 1) {
    return [trimmed];
  }
  const suffixMatch = lower.match(/(ful|less|ness|ments?|ly)$/);

  const splitPoints = [];
  for (let n = 0; n < nuclei.length - 1; n++) {
    const prev = nuclei[n];
    const next = nuclei[n + 1];
    const gapStart = prev.end;
    const gapEnd = next.start;
    const cluster = lower.slice(gapStart, gapEnd);

    if (cluster.length === 0) {
      // Adjacent separate vowels (e.g., "li-on", "pi-a-no")
      splitPoints.push(gapStart);
    } else if (cluster === 'x') {
      // 'x' (/ks/) closes preceding short vowel ("box-es", "fox-es", "mix-er", "tax-i")
      splitPoints.push(gapEnd);
    } else if (
      // Keep internal silent 'e' attached to root before consonant suffix ("care-ful", "lone-ly")
      suffixMatch &&
      gapEnd === lower.length - suffixMatch[0].length &&
      lower[gapEnd - 1] === 'e'
    ) {
      splitPoints.push(gapEnd);
    } else if (cluster.length === 1) {
      // V-CV (unless consonant + le at end)
      splitPoints.push(gapStart);
    } else if (cluster.length === 2 && cluster[0] === cluster[1]) {
      // Double consonant: split between them ("hap-py", "but-ter")
      splitPoints.push(gapStart + 1);
    } else if (
      cluster === 'ck' ||
      cluster === 'tch' ||
      ((cluster.endsWith('sh') || cluster.endsWith('ch')) && /^(?:es|ed|er|ers|ing)$/.test(lower.slice(gapEnd)))
    ) {
      // Keep 'ck'/'tch' in coda; keep 'sh'/'ch' endings before inflectional suffixes ("wish-es", "watch-es", "bench-es", "teach-er")
      splitPoints.push(gapEnd);
    } else if (
      // Consonant + 'le' / 'les' final syllable ("ta-ble", "ta-bles", "can-dle", "can-dles", "pick-les")
      n === nuclei.length - 2 &&
      (lower.endsWith('le') || lower.endsWith('les')) &&
      cluster.endsWith('l') &&
      cluster.length >= 2
    ) {
      splitPoints.push(cluster === 'ckl' ? gapStart + 2 : Math.max(gapStart, gapEnd - 2));
    } else {
      // Maximal onset: keep largest legal English onset with the following syllable,
      // while leaving at least one consonant in the coda when cluster length >= 2 (except digraphs).
      if (VALID_ONSETS.has(cluster) && cluster.length === 2 && /^(?:ch|sh|th|ph|wh)$/.test(cluster)) {
        splitPoints.push(gapStart);
      } else {
        let chosen = gapStart + 1;
        for (let k = gapStart + 1; k < gapEnd; k++) {
          const onset = lower.slice(k, gapEnd);
          if (VALID_ONSETS.has(onset)) {
            chosen = k;
            break;
          }
        }
        splitPoints.push(chosen);
      }
    }
  }

  const syllables = [];
  let cursor = 0;
  for (const pt of splitPoints) {
    if (pt > cursor && pt < trimmed.length) {
      syllables.push(trimmed.slice(cursor, pt));
      cursor = pt;
    }
  }
  if (cursor < trimmed.length) {
    syllables.push(trimmed.slice(cursor));
  }

  return syllables.length ? syllables : [trimmed];
}

export function getSyllables(phrase) {
  if (!phrase) return '';
  const cleanPhrase = phrase.toLowerCase().trim();
  if (SYLLABLE_DICT[cleanPhrase]) {
    return SYLLABLE_DICT[cleanPhrase].join(' · ');
  }
  const words = phrase.trim().split(/\s+/);
  const parts = [];
  for (const w of words) {
    parts.push(...splitWordSyllables(w));
  }
  return parts.join(' · ');
}

/**
 * Extract the target word or short phrase (1-4 words) following the "spell" trigger.
 * Supports sight words ("spell the", "spell please", "spell a") while stripping
 * surrounding filler when a content word follows ("spell the word dog please" -> "dog").
 */
export function extractTargetWord(transcript) {
  if (!transcript || typeof transcript !== 'string') return null;

  // Normalize curly/smart apostrophes, quotes, and dashes from iOS/Safari/Whisper
  const normalized = transcript
    .replace(/[\u2018\u2019\u201B\u2032]/g, "'")
    .replace(/[\u201C\u201D\u201F\u2033]/g, '"')
    .replace(/[\u2013\u2014]/g, ' ');

  // Reject self-speech echo phrasing ("cat is spelled C, A, T" / "C, A, T spells cat"),
  // while still allowing a user asking "How do you spell spells?"
  if (/\bis\s+spelled\b/i.test(normalized)) return null;
  if (/\bspells\b/i.test(normalized) && !/\bspell\s+spells\b/i.test(normalized)) return null;

  // Preserve internal apostrophes and hyphens while removing outer punctuation
  const clean = normalized
    .replace(/[.,\/#!$%\^&\*;:{}=\_`~()?"]/g, ' ')
    .replace(/(^|\s)'+|'+(\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!clean) return null;

  const spellMatch = clean.match(/\bspell\b/i);
  if (!spellMatch) return null;

  const afterSpell = clean.slice(spellMatch.index + spellMatch[0].length).trim();
  if (!afterSpell) return null;

  let candidate = afterSpell;

  // Strip trailing polite phrases ONLY if something remains before them
  const trailingFillerRegex = /(?:\s+(?:please|for\s+me|for\s+us|thank\s+you|thanks))+$/i;
  const withoutTrailing = candidate.replace(trailingFillerRegex, '').trim();
  if (withoutTrailing) {
    candidate = withoutTrailing;
  }

  // Strip leading filler phrases ONLY if something remains after them
  // (so "Spell the" -> "the", while "Spell the word elephant" -> "elephant")
  const leadingFillerRegex = /^(?:out\s+|me\s+|us\s+|for\s+me\s+|for\s+us\s+|the\s+words?\s+|this\s+words?\s+|words?\s+|the\s+|a\s+|an\s+)+/i;
  const withoutLeading = candidate.replace(leadingFillerRegex, '').trim();
  if (withoutLeading) {
    candidate = withoutLeading;
  }

  if (!candidate) return null;

  const words = candidate
    .split(/\s+/)
    .map((w) => w.replace(/^['\-]+|['\-]+$/g, ''))
    .filter((w) => /[a-z0-9]/i.test(w));
  if (words.length === 0) return null;

  // Limit multi-word phrases to 4 words (e.g. "Madison Square Garden", "Statue of Liberty")
  candidate = words.slice(0, 4).join(' ');

  // Apply custom family pronunciation overrides
  const lower = candidate.toLowerCase();
  if (CUSTOM_PRONUNCIATIONS[lower]) {
    return CUSTOM_PRONUNCIATIONS[lower];
  }

  return candidate;
}

export function parseSpellingList(raw, maxItems = 30) {
  if (!raw || typeof raw !== 'string') return [];
  const seen = new Set();
  const list = [];
  for (const part of raw.split(/[\n,]+/)) {
    const clean = part
      .replace(/[.,\/#!$%\^&\*;:{}=\_`~()?"]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!clean || !/[a-z0-9]/i.test(clean)) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    list.push(clean);
    if (list.length >= maxItems) break;
  }
  return list;
}

const PHONICS_GRAPHEMES = Object.freeze({
  tch: 'chuh',
  igh: 'eye',
  ch: 'chuh',
  sh: 'shhh',
  th: 'thhh',
  ph: 'fff',
  wh: 'wuh',
  ck: 'kuh',
  ng: 'ng',
  qu: 'kwuh',
  ee: 'ee',
  oo: 'oo',
  ai: 'ay',
  ay: 'ay',
  ea: 'ee',
  oa: 'oh',
  ou: 'ow',
  ow: 'ow',
  oi: 'oy',
  oy: 'oy',
  ar: 'ar',
  er: 'er',
  ir: 'er',
  or: 'or',
  ur: 'er'
});

const DOUBLE_CONSONANTS = new Set(['b', 'd', 'f', 'g', 'l', 'm', 'n', 'p', 'r', 's', 't', 'z']);

/**
 * Splits a word or phrase into grapheme-level phonics units (digraphs, vowel teams,
 * r-controlled vowels, double consonants, and single letters) with exact alphanumeric char indices.
 */
export function tokenizePhonics(phrase) {
  if (!phrase) return [];
  const trimmed = String(phrase).trim();
  const chars = [];
  let charIdx = 0;
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (/[A-Za-z0-9]/.test(ch)) {
      const next = trimmed[i + 1] || '';
      chars.push({ ch, lower: ch.toLowerCase(), idx: charIdx++, endWord: next === ' ' || next === '-' });
    }
  }

  const units = [];
  let i = 0;
  while (i < chars.length) {
    const c0 = chars[i];
    const c1 = !c0.endWord ? chars[i + 1] : null;
    const c2 = c1 && !c1.endWord ? chars[i + 2] : null;

    if (c1 && c2) {
      const tri = c0.lower + c1.lower + c2.lower;
      if (PHONICS_GRAPHEMES[tri]) {
        units.push({ grapheme: tri, sound: PHONICS_GRAPHEMES[tri], charIndices: [c0.idx, c1.idx, c2.idx], isEndOfSubword: c2.endWord });
        i += 3;
        continue;
      }
    }

    if (c1) {
      const di = c0.lower + c1.lower;
      if (PHONICS_GRAPHEMES[di]) {
        units.push({ grapheme: di, sound: PHONICS_GRAPHEMES[di], charIndices: [c0.idx, c1.idx], isEndOfSubword: c1.endWord });
        i += 2;
        continue;
      }
      if (c0.lower === c1.lower && DOUBLE_CONSONANTS.has(c0.lower)) {
        units.push({ grapheme: di, sound: PHONICS_SOUNDS[c0.lower] || c0.lower, charIndices: [c0.idx, c1.idx], isEndOfSubword: c1.endWord });
        i += 2;
        continue;
      }
    }

    units.push({
      grapheme: c0.lower,
      sound: PHONICS_SOUNDS[c0.lower] || c0.lower,
      charIndices: [c0.idx],
      isEndOfSubword: c0.endWord
    });
    i += 1;
  }

  return units;
}

export function getPhonicsGuide(word) {
  if (!word) return '';
  return tokenizePhonics(word)
    .map((u) => u.sound)
    .join(' · ');
}

export const LOCAL_PROFANITY = new Set([
  'poop', 'poopy', 'poopoo', 'pooping', 'pooped', 'pee', 'peeing', 'peed', 'peepee',
  'fart', 'farting', 'farted', 'farts', 'crap', 'crappy', 'craps', 'butt', 'butts',
  'butthole', 'boob', 'boobs', 'booby', 'boobies', 'tits', 'titty', 'titties',
  'damn', 'damned', 'dammit', 'hell', 'heck', 'shit', 'shits', 'shitty', 'shitting',
  'bullshit', 'horseshit', 'dipshit', 'fuck', 'fucks', 'fucked', 'fucker', 'fucking',
  'motherfucker', 'motherfucking', 'bitch', 'bitches', 'bitchy', 'bitching',
  'ass', 'asses', 'asshole', 'assholes', 'jackass', 'dumbass', 'badass', 'fatass',
  'bastard', 'bastards', 'dick', 'dicks', 'dickhead', 'cock', 'cocks', 'piss',
  'pissed', 'pissing', 'cunt', 'cunts', 'whore', 'whores', 'slut', 'sluts', 'slutty',
  'pussy', 'penis', 'vagina', 'dildo', 'porn', 'porno', 'hentai', 'sex', 'sexy',
  'orgasm', 'masturbate', 'nude', 'nudes', 'naked', 'booger', 'turd', 'turds',
  'douche', 'douchebag', 'wanker', 'twat', 'prick', 'pricks', 'bollocks', 'arse',
  'arsehole', 'bugger', 'cuck', 'kys', 'suicide', 'murder', 'nigger', 'niggers',
  'nigga', 'niggas', 'faggot', 'faggots', 'fag', 'fags', 'retard', 'retarded',
  'spic', 'kike', 'chink', 'wetback', 'tranny', 'dyke', 'coon', 'twink', 'skank',
  'hoe', 'hoes', 'thot', 'milf', 'stfu', 'wtf', 'lmfao', 'gtfo'
]);

const LEET_MAP = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's' };

function normalizeProfanityToken(token) {
  const mapped = token.replace(/[013457@$]/g, (c) => LEET_MAP[c] || c).replace(/[^a-z]/g, '');
  if (!mapped) return '';
  // Collapse 3+ repeated letters ("fuuuuck" -> "fuck", "pooooop" -> "poop")
  const collapsed = mapped.replace(/(.)\1{2,}/g, '$1');
  const collapsedDouble = mapped.replace(/(.)\1+/g, '$1');
  return [mapped, collapsed, collapsedDouble];
}

/**
 * 100% on-device, zero-network, COPPA-safe word filter (< 0.05 ms).
 * Matches whole normalized tokens only so benign words ("grass", "hello", "butterfly",
 * "shell", "grape", "peacock", "raccoon", "scrap") never false-positive.
 */
export function checkIsProfane(text) {
  if (!text || typeof text !== 'string') return false;
  const clean = text.toLowerCase().trim();
  if (!clean) return false;
  if (LOCAL_PROFANITY.has(clean)) return true;

  const parts = clean.split(/[\s\-_]+/).filter(Boolean);
  for (const part of parts) {
    if (LOCAL_PROFANITY.has(part)) return true;
    const variants = normalizeProfanityToken(part);
    if (!variants) continue;
    for (const v of variants) {
      if (v && LOCAL_PROFANITY.has(v)) return true;
    }
  }
  return false;
}
