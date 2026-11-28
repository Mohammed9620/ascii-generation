import { TEMPLATES } from './templates.js';
import { EFFECTS } from './effects.js';

export const IMAGE_MODE_SCENE = {
  id: 'image',
  name: 'Image to ASCII',
  category: 'mode',
  type: 'image',
  aliases: [
    'image',
    'img',
    'photo',
    'picture',
    'pic',
    'upload',
    'image-to-ascii',
    'image to ascii',
    'ascii image',
    'صورة',
    'صوره',
    'صور',
  ],
  supportsDirection: false,
  interactionHint: 'Local-only conversion · hover to spotlight scanline',
  defaults: { speed: 1.0, size: 'medium', color: 'neon', charset: 'classic', direction: 'right', seed: 1337 },
};

export const ALL_SCENES = [...TEMPLATES, ...EFFECTS, IMAGE_MODE_SCENE];

export function normalizePrompt(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '') // Arabic tashkeel diacritics
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N}\s-]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  let prev = new Array(n + 1);
  let curr = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[n];
}

function similarity(query, candidate) {
  if (!query || !candidate) return 0;
  if (query === candidate) return 1;

  const maxLen = Math.max(query.length, candidate.length);
  const dist = levenshtein(query, candidate);
  let score = 1 - dist / maxLen;

  if (candidate.startsWith(query) || query.startsWith(candidate)) {
    score += 0.25;
  } else if (candidate.includes(query) || query.includes(candidate)) {
    score += 0.15;
  }

  // Shared character bigram bonus for typos/transpositions
  if (query.length >= 2 && candidate.length >= 2) {
    const qBigrams = new Set();
    for (let i = 0; i < query.length - 1; i++) qBigrams.add(query.slice(i, i + 2));
    let shared = 0;
    for (let i = 0; i < candidate.length - 1; i++) {
      if (qBigrams.has(candidate.slice(i, i + 2))) shared++;
    }
    score += (shared / Math.max(1, Math.max(qBigrams.size, candidate.length - 1))) * 0.22;
  }

  return score;
}

export function matchPrompt(rawPrompt) {
  const query = normalizePrompt(rawPrompt);
  if (!query) {
    return { matched: false, normalized: '', scene: null, suggestions: [] };
  }

  // 1. Exact ID / name / alias match
  for (const scene of ALL_SCENES) {
    const keys = [scene.id, scene.name, ...(scene.aliases || [])].map(normalizePrompt);
    if (keys.includes(query)) {
      return { matched: true, normalized: query, scene, suggestions: [] };
    }
  }

  // 2. Multi-word phrase containing an exact supported token (e.g. "swimming fish", "neon rain")
  const tokens = query.split(' ').filter(Boolean);
  if (tokens.length > 1) {
    for (const scene of ALL_SCENES) {
      const keys = [scene.id, ...(scene.aliases || [])].map(normalizePrompt);
      if (tokens.some((tok) => keys.includes(tok))) {
        return { matched: true, normalized: query, scene, suggestions: [] };
      }
    }
  }

  // 3. Unsupported or near-miss: stop at Matching template & return closest 3 suggestions
  const scored = ALL_SCENES.map((scene) => {
    const keys = [scene.id, scene.name, ...(scene.aliases || [])].map(normalizePrompt);
    let best = 0;
    for (const k of keys) {
      const s = similarity(query, k);
      if (s > best) best = s;
    }
    return { scene, score: best };
  });

  scored.sort((a, b) => b.score - a.score || a.scene.id.localeCompare(b.scene.id));
  const suggestions = scored.slice(0, 3).map((x) => x.scene);

  return {
    matched: false,
    normalized: query,
    scene: null,
    suggestions,
  };
}

export function getSceneById(id) {
  return ALL_SCENES.find((s) => s.id === id) || null;
}
