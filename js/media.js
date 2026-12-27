// Deduplicated, cached, relevance-scored line-art illustration & reference lookup

import { getBundledIconUri } from './starter-icons.js';

const INK_COLOR_PARAM = '%231d1a16';
const iconUrl = (prefix, name) =>
  getBundledIconUri(`${prefix}/${name}`) ||
  `https://api.iconify.design/${prefix}/${name}.svg?color=${INK_COLOR_PARAM}`;

// Curated kid-friendly line-art picture shelf (synced with sw.js offline precache)
export const PICTURE_CATALOG = Object.freeze([
  {
    category: 'Fruit',
    items: [
      { word: 'apple', url: iconUrl('lucide', 'apple') },
      { word: 'banana', url: iconUrl('lucide', 'banana') },
      { word: 'cherry', url: iconUrl('lucide', 'cherry') },
      { word: 'grape', url: iconUrl('lucide', 'grape') },
      { word: 'orange', url: iconUrl('lucide', 'citrus') },
      { word: 'watermelon', url: iconUrl('tabler', 'melon') }
    ]
  },
  {
    category: 'Animals',
    items: [
      { word: 'cat', url: iconUrl('lucide', 'cat') },
      { word: 'dog', url: iconUrl('lucide', 'dog') },
      { word: 'butterfly', url: iconUrl('tabler', 'butterfly') },
      { word: 'bird', url: iconUrl('lucide', 'bird') },
      { word: 'fish', url: iconUrl('lucide', 'fish') },
      { word: 'turtle', url: iconUrl('lucide', 'turtle') },
      { word: 'rabbit', url: iconUrl('lucide', 'rabbit') },
      { word: 'squirrel', url: iconUrl('lucide', 'squirrel') }
    ]
  },
  {
    category: 'Nature & Space',
    items: [
      { word: 'sun', url: iconUrl('lucide', 'sun') },
      { word: 'moon', url: iconUrl('lucide', 'moon') },
      { word: 'star', url: iconUrl('lucide', 'star') },
      { word: 'rainbow', url: iconUrl('lucide', 'rainbow') },
      { word: 'flower', url: iconUrl('lucide', 'flower-2') },
      { word: 'tree', url: iconUrl('lucide', 'tree-pine') },
      { word: 'cloud', url: iconUrl('lucide', 'cloud') },
      { word: 'rocket', url: iconUrl('lucide', 'rocket') }
    ]
  },
  {
    category: 'Everyday',
    items: [
      { word: 'house', url: iconUrl('lucide', 'house') },
      { word: 'car', url: iconUrl('lucide', 'car') },
      { word: 'bike', url: iconUrl('lucide', 'bike') },
      { word: 'airplane', url: iconUrl('lucide', 'plane') },
      { word: 'pizza', url: iconUrl('lucide', 'pizza') },
      { word: 'cake', url: iconUrl('lucide', 'cake') },
      { word: 'book', url: iconUrl('lucide', 'book-open') },
      { word: 'umbrella', url: iconUrl('lucide', 'umbrella') }
    ]
  }
]);

// Flatten catalog + verified HTTP-200 kid line-art icons & aliases into O(1) instant lookup
const starterEntries = {};
for (const group of PICTURE_CATALOG) {
  for (const item of group.items) {
    starterEntries[item.word] = item.url;
  }
}
Object.assign(starterEntries, {
  grapes: starterEntries.grape,
  puppy: starterEntries.dog,
  kitten: starterEntries.cat,
  bunny: starterEntries.rabbit,
  plane: starterEntries.airplane,
  bicycle: starterEntries.bike,
  home: starterEntries.house,
  lemon: iconUrl('tabler', 'lemon'),
  carrot: iconUrl('lucide', 'carrot'),
  cookie: iconUrl('lucide', 'cookie'),
  'ice cream': iconUrl('lucide', 'ice-cream-cone'),
  snail: iconUrl('lucide', 'snail'),
  heart: iconUrl('lucide', 'heart'),
  crown: iconUrl('lucide', 'crown'),
  horse: iconUrl('tabler', 'horse'),
  pig: iconUrl('tabler', 'pig'),
  spider: iconUrl('tabler', 'spider'),
  dragon: iconUrl('tabler', 'dragon'),
  bread: iconUrl('tabler', 'bread'),
  cheese: iconUrl('tabler', 'cheese'),
  egg: iconUrl('lucide', 'egg'),
  milk: iconUrl('lucide', 'milk'),
  candy: iconUrl('lucide', 'candy'),
  lollipop: iconUrl('lucide', 'lollipop'),
  truck: iconUrl('lucide', 'truck'),
  bus: iconUrl('lucide', 'bus'),
  train: iconUrl('lucide', 'train-front'),
  boat: iconUrl('lucide', 'sailboat'),
  sailboat: iconUrl('lucide', 'sailboat'),
  ship: iconUrl('lucide', 'ship'),
  mountain: iconUrl('lucide', 'mountain'),
  tent: iconUrl('lucide', 'tent'),
  castle: iconUrl('lucide', 'castle'),
  clock: iconUrl('lucide', 'clock'),
  watch: iconUrl('lucide', 'clock'),
  pencil: iconUrl('lucide', 'pencil'),
  scissors: iconUrl('lucide', 'scissors'),
  guitar: iconUrl('lucide', 'guitar'),
  drum: iconUrl('lucide', 'drum'),
  balloon: iconUrl('tabler', 'balloon'),
  gift: iconUrl('lucide', 'gift'),
  present: iconUrl('lucide', 'gift'),
  glasses: iconUrl('lucide', 'glasses'),
  key: iconUrl('lucide', 'key-round'),
  lamp: iconUrl('lucide', 'lamp'),
  bed: iconUrl('lucide', 'bed'),
  phone: iconUrl('lucide', 'smartphone'),
  camera: iconUrl('lucide', 'camera'),
  computer: iconUrl('lucide', 'laptop'),
  laptop: iconUrl('lucide', 'laptop'),
  robot: iconUrl('lucide', 'bot'),
  ghost: iconUrl('lucide', 'ghost'),
  flame: iconUrl('lucide', 'flame'),
  fire: iconUrl('lucide', 'flame'),
  snowflake: iconUrl('lucide', 'snowflake'),
  snow: iconUrl('lucide', 'snowflake'),
  anchor: iconUrl('lucide', 'anchor'),
  bell: iconUrl('lucide', 'bell'),
  leaf: iconUrl('lucide', 'leaf'),
  feather: iconUrl('lucide', 'feather'),
  bone: iconUrl('lucide', 'bone'),
  paw: iconUrl('lucide', 'paw-print'),
  music: iconUrl('lucide', 'music'),
  palette: iconUrl('lucide', 'palette'),
  brush: iconUrl('lucide', 'paintbrush'),
  paintbrush: iconUrl('lucide', 'paintbrush'),
  hammer: iconUrl('lucide', 'hammer'),
  wrench: iconUrl('lucide', 'wrench'),
  trophy: iconUrl('lucide', 'trophy'),
  medal: iconUrl('lucide', 'medal'),
  flag: iconUrl('lucide', 'flag'),
  compass: iconUrl('lucide', 'compass'),
  globe: iconUrl('lucide', 'globe'),
  earth: iconUrl('lucide', 'globe'),
  map: iconUrl('lucide', 'map'),
  school: iconUrl('lucide', 'school'),
  shirt: iconUrl('lucide', 'shirt'),
  shoe: iconUrl('tabler', 'shoe'),
  footprints: iconUrl('lucide', 'footprints'),
  smile: iconUrl('lucide', 'smile')
});

export const OFFLINE_STARTER_ICONS = Object.freeze(starterEntries);

// Pure grammar / sight words where an arbitrary icon is confusing rather than helpful
const NON_VISUAL_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'if', 'in', 'on', 'at', 'to', 'for', 'of', 'by',
  'is', 'am', 'are', 'was', 'were', 'be', 'been', 'being', 'has', 'have', 'had',
  'do', 'does', 'did', 'can', 'could', 'will', 'would', 'shall', 'should', 'may', 'might', 'must',
  'it', 'its', 'he', 'him', 'his', 'she', 'her', 'we', 'us', 'our', 'they', 'them', 'their',
  'you', 'your', 'me', 'my', 'i', 'this', 'that', 'these', 'those',
  'what', 'when', 'where', 'who', 'whom', 'whose', 'which', 'why', 'how',
  'not', 'no', 'yes', 'so', 'very', 'just', 'also', 'because', 'with', 'from', 'into',
  'about', 'please', 'thank', 'thanks', 'here', 'there', 'then', 'than', 'some', 'any',
  'all', 'more', 'most', 'other', 'each', 'every', 'many', 'much', 'such', 'only', 'now', 'out'
]);

const REJECTED_ICON_TOKENS = new Set([
  'brand', 'filled', 'fill', 'solid', 'color', 'off', 'slash', 'x', 'plus', 'minus',
  'edit', 'settings', 'cog', 'check', 'alert', 'exclamation', 'question', 'dots', 'code', 'api'
]);

const LINE_ART_PREFIXES = 'lucide,tabler,icon-park-outline,iconoir,streamline';
const MAX_CACHE_ENTRIES = 150;
const MEDIA_STORAGE_KEY = 'speak_media_cache_v1';
const MEDIA_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const mediaCache = new Map();
const inFlightMedia = new Map();
let persistTimer = null;

function hydratePersistentCache() {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(MEDIA_STORAGE_KEY);
    if (!raw) return;
    const entries = JSON.parse(raw);
    if (!Array.isArray(entries)) return;
    const now = Date.now();
    for (const [k, v] of entries) {
      if (typeof k !== 'string' || !v || typeof v !== 'object') continue;
      if (v.ts && now - v.ts > MEDIA_CACHE_TTL_MS) continue;
      const starterIcon = OFFLINE_STARTER_ICONS[k] || OFFLINE_STARTER_ICONS[singularizeWord(k)] || null;
      const iconUrlSafe = starterIcon || (v.iconUrl && isSafeHttpsUrl(v.iconUrl) ? v.iconUrl : null);
      const refUrlSafe = v.referenceUrl && isSafeHttpsUrl(v.referenceUrl) ? v.referenceUrl : '';
      if (!refUrlSafe && !iconUrlSafe) continue;
      mediaCache.set(k, {
        iconUrl: iconUrlSafe,
        isLineArt: Boolean(iconUrlSafe),
        referenceUrl: refUrlSafe,
        serviceName: String(v.serviceName || 'Wikipedia'),
        ts: v.ts || now
      });
      if (mediaCache.size >= MAX_CACHE_ENTRIES) break;
    }
  } catch {}
}

function schedulePersistCache() {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') return;
  clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    try {
      // Omit inline bundled data: URIs from localStorage (resolved in 0.1us from starter-icons.js)
      const serialized = Array.from(mediaCache.entries())
        .slice(-MAX_CACHE_ENTRIES)
        .map(([k, v]) => [
          k,
          {
            iconUrl: v.iconUrl && isSafeHttpsUrl(v.iconUrl) ? v.iconUrl : null,
            referenceUrl: v.referenceUrl || '',
            serviceName: v.serviceName || '',
            ts: v.ts
          }
        ]);
      window.localStorage.setItem(MEDIA_STORAGE_KEY, JSON.stringify(serialized));
    } catch {}
  }, 400);
}

const IRREGULAR_SINGULARS = Object.freeze({
  children: 'child',
  feet: 'foot',
  geese: 'goose',
  leaves: 'leaf',
  lives: 'life',
  loaves: 'loaf',
  men: 'man',
  mice: 'mouse',
  people: 'person',
  scarves: 'scarf',
  teeth: 'tooth',
  thieves: 'thief',
  wives: 'wife',
  wolves: 'wolf',
  women: 'woman',
  knives: 'knife',
  elves: 'elf',
  shelves: 'shelf',
  calves: 'calf',
  halves: 'half',
  cookies: 'cookie',
  movies: 'movie',
  brownies: 'brownie',
  smoothies: 'smoothie'
});

function rememberCache(key, value) {
  if (mediaCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = mediaCache.keys().next().value;
    mediaCache.delete(oldestKey);
  }
  mediaCache.set(key, { ...value, ts: Date.now() });
  schedulePersistCache();
}

export function singularizeWord(word) {
  const lower = String(word || '').toLowerCase().trim();
  if (IRREGULAR_SINGULARS[lower]) return IRREGULAR_SINGULARS[lower];
  if (lower.length <= 3 || lower.includes(' ')) return lower;
  if (lower.endsWith('ies') && lower.length > 4) return `${lower.slice(0, -3)}y`;
  if (/(?:tomato|potato|hero|echo|volcano|tornado|torpedo|mosquito)es$/.test(lower)) {
    return lower.slice(0, -2);
  }
  if (/(?:ches|shes|xes|zzes|sses)$/.test(lower) && lower.length > 4) {
    return lower.slice(0, -2);
  }
  if (/(?:buses|gases)$/.test(lower)) {
    return lower.slice(0, -2);
  }
  if (lower.endsWith('s') && !/(?:ss|us|is|os)$/.test(lower)) {
    return lower.slice(0, -1);
  }
  return lower;
}

/**
 * Strictly scores Iconify search hits so unrelated substring matches
 * (e.g., "the" -> "thermometer", "cat" -> "category") are rejected.
 */
export function pickRelevantOutlineIcon(icons, queryWord) {
  if (!Array.isArray(icons) || icons.length === 0 || !queryWord) return null;

  const lower = queryWord.toLowerCase().trim();
  const singular = singularizeWord(lower);
  const hyphenated = lower.replace(/\s+/g, '-');
  const queryWords = lower.split(/\s+/).filter(Boolean);

  let bestIcon = null;
  let bestScore = -1;

  for (const fullId of icons) {
    const [prefix, iconName] = String(fullId).split(':');
    if (!prefix || !iconName) continue;

    const nameLower = iconName.toLowerCase();
    const tokens = nameLower.split(/[-_]+/).filter(Boolean);

    // Reject noisy UI modifier/brand variants
    if (tokens.some((t) => REJECTED_ICON_TOKENS.has(t))) continue;

    let score = -1;
    if (nameLower === lower || nameLower === singular || nameLower === hyphenated) {
      score = 100;
    } else if (queryWords.length === 1) {
      if (tokens.includes(lower) || tokens.includes(singular)) {
        // Prefer concise names (e.g., "cat-outline" over "cat-sitting-basket")
        score = Math.max(40, 80 - (tokens.length - 1) * 15);
      }
    } else {
      // Multi-word phrase: require all phrase tokens to appear in the icon name
      const allMatch = queryWords.every((qw) => tokens.includes(qw) || tokens.includes(singularizeWord(qw)));
      if (allMatch) {
        score = Math.max(45, 90 - Math.max(0, tokens.length - queryWords.length) * 12);
      }
    }

    if (score < 0) continue;

    // Slight preference for crisp outline/lucide/tabler collections
    if (prefix === 'lucide' || prefix === 'tabler') score += 8;
    else if (prefix === 'icon-park-outline' || prefix === 'iconoir') score += 4;

    if (score > bestScore) {
      bestScore = score;
      bestIcon = { prefix, iconName };
    }
  }

  if (!bestIcon) return null;
  return `https://api.iconify.design/${bestIcon.prefix}/${bestIcon.iconName}.svg?color=${INK_COLOR_PARAM}`;
}

export function peekCachedMedia(word) {
  if (!word) return null;
  const clean = word.trim().toLowerCase();
  if (mediaCache.has(clean)) {
    return mediaCache.get(clean);
  }
  const singular = singularizeWord(clean);
  const starterUrl = OFFLINE_STARTER_ICONS[clean] || OFFLINE_STARTER_ICONS[singular];
  if (starterUrl) {
    return {
      iconUrl: starterUrl,
      isLineArt: true,
      referenceUrl: '',
      serviceName: '',
      partial: true
    };
  }
  return null;
}

async function fetchJsonWithTimeout(url, timeoutMs, outerSignal) {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  if (outerSignal) {
    if (outerSignal.aborted) return null;
    outerSignal.addEventListener('abort', onAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    if (outerSignal) outerSignal.removeEventListener('abort', onAbort);
  }
}

async function fetchLineArtIcon(cleanWord, signal) {
  const lower = cleanWord.toLowerCase();
  if (NON_VISUAL_WORDS.has(lower)) {
    return { iconUrl: null, isLineArt: false };
  }

  const singular = singularizeWord(lower);
  const starterUrl = OFFLINE_STARTER_ICONS[lower] || OFFLINE_STARTER_ICONS[singular];
  if (starterUrl) {
    return { iconUrl: starterUrl, isLineArt: true };
  }

  const searchTerm = singular !== lower ? singular : lower;
  const query = encodeURIComponent(searchTerm);

  const primary = await fetchJsonWithTimeout(
    `https://api.iconify.design/search?query=${query}&prefixes=${LINE_ART_PREFIXES}&limit=16`,
    2200,
    signal
  );
  const primaryUrl = pickRelevantOutlineIcon(primary?.icons, cleanWord);
  if (primaryUrl) return { iconUrl: primaryUrl, isLineArt: true };

  if (lower.includes(' ')) {
    const queryHyphen = encodeURIComponent(lower.replace(/\s+/g, '-'));
    const hyphenData = await fetchJsonWithTimeout(
      `https://api.iconify.design/search?query=${queryHyphen}&prefixes=${LINE_ART_PREFIXES}&limit=12`,
      1800,
      signal
    );
    const hyphenUrl = pickRelevantOutlineIcon(hyphenData?.icons, cleanWord);
    if (hyphenUrl) return { iconUrl: hyphenUrl, isLineArt: true };
  }

  return { iconUrl: null, isLineArt: false };
}

export function isSafeHttpsUrl(raw) {
  if (!raw || typeof raw !== 'string') return false;
  try {
    return new URL(raw).protocol === 'https:';
  } catch {
    return false;
  }
}

async function fetchWikipediaSummary(cleanWord, signal) {
  const wikiSlug = encodeURIComponent(cleanWord.replace(/\s+/g, '_'));
  const fallbackWikiUrl = `https://en.wikipedia.org/wiki/${wikiSlug}`;
  const dictUrl = `https://dict.org/bin/Dict?Form=Dict1&Query=${encodeURIComponent(cleanWord)}&Strategy=*&Database=*`;

  const data = await fetchJsonWithTimeout(
    `https://en.wikipedia.org/api/rest_v1/page/summary/${wikiSlug}`,
    2200,
    signal
  );

  if (data && data.type !== 'missingtitle') {
    const rawPage = data.content_urls?.desktop?.page;
    const referenceUrl = isSafeHttpsUrl(rawPage) ? rawPage : fallbackWikiUrl;
    return { referenceUrl, serviceName: 'Wikipedia' };
  }

  return { referenceUrl: dictUrl, serviceName: 'dict.org' };
}

hydratePersistentCache();

/**
 * Resolves drawable line-art SVG illustration and verified reference link in parallel.
 * Strictly serves line-art icons (never unmoderated Wikipedia photographs) for kid safety & drawing clarity.
 */
export async function resolveWordMedia(word, signal, { skipReference = false } = {}) {
  if (!word) {
    return { iconUrl: null, isLineArt: false, referenceUrl: '', serviceName: '' };
  }

  const cleanWord = word.trim();
  const cacheKey = cleanWord.toLowerCase();
  if (mediaCache.has(cacheKey)) {
    return mediaCache.get(cacheKey);
  }

  const singular = singularizeWord(cacheKey);
  const starterUrl = OFFLINE_STARTER_ICONS[cacheKey] || OFFLINE_STARTER_ICONS[singular] || null;
  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;

  if (isOffline || (skipReference && starterUrl)) {
    const wikiSlug = encodeURIComponent(cleanWord.replace(/\s+/g, '_'));
    return {
      iconUrl: starterUrl,
      isLineArt: Boolean(starterUrl),
      referenceUrl: skipReference ? '' : `https://en.wikipedia.org/wiki/${wikiSlug}`,
      serviceName: skipReference ? '' : 'Wikipedia'
    };
  }

  if (!signal && !skipReference && inFlightMedia.has(cacheKey)) {
    return inFlightMedia.get(cacheKey);
  }

  const lookupPromise = (async () => {
    const [iconResult, wikiResult] = await Promise.all([
      fetchLineArtIcon(cleanWord, signal),
      skipReference
        ? Promise.resolve({ referenceUrl: '', serviceName: '' })
        : fetchWikipediaSummary(cleanWord, signal)
    ]);

    if (signal?.aborted) {
      return null;
    }

    const finalIconUrl = iconResult.iconUrl || null;
    const resolved = {
      iconUrl: finalIconUrl,
      isLineArt: Boolean(finalIconUrl),
      referenceUrl: wikiResult.referenceUrl,
      serviceName: wikiResult.serviceName
    };

    // Only persist full online resolutions to cache (never poison cache with skipped refs or offline errors)
    if (!skipReference && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
      rememberCache(cacheKey, resolved);
    }
    return resolved;
  })();

  if (!signal && !skipReference) {
    inFlightMedia.set(cacheKey, lookupPromise);
  }
  try {
    return await lookupPromise;
  } finally {
    if (!signal && !skipReference) inFlightMedia.delete(cacheKey);
  }
}
