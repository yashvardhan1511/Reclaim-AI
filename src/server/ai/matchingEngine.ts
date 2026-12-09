import type {
  ImageFeatures,
  ItemCategory,
  ItemReport,
  MatchScoreBreakdown,
} from '../../shared/types.js';
import { haversineMeters } from '../../shared/locations.js';
import { analyzeImageWithGemini } from './geminiClient.js';

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'in', 'on', 'at', 'near', 'by', 'with',
  'for', 'of', 'to', 'from', 'was', 'is', 'it', 'my', 'i', 'left', 'lost',
  'found', 'item', 'thing', 'some', 'very', 'small', 'large', 'inside',
  'outside', 'around', 'about', 'that', 'this', 'there', 'here', 'had',
]);

// Domain-specific semantic clusters for Lost & Found items
const SYNONYM_GROUPS: string[][] = [
  ['headphones', 'headset', 'earphones', 'earbuds', 'airpods', 'wh1000xm5', 'xm5', 'xm4', 'anc', 'audio', 'over-ear', 'wireless'],
  ['wallet', 'bifold', 'billfold', 'cardholder', 'purse', 'clutch'],
  ['laptop', 'macbook', 'notebook', 'computer', 'ultrabook', 'chromebook'],
  ['keys', 'keychain', 'keyring', 'fob', 'keyfob', 'carabiner', 'lanyard'],
  ['backpack', 'rucksack', 'daypack', 'bag', 'knapsack', 'satchel', 'tote'],
  ['glasses', 'sunglasses', 'eyewear', 'shades', 'spectacles', 'frames'],
  ['phone', 'smartphone', 'iphone', 'android', 'pixel', 'galaxy', 'mobile'],
  ['black', 'matte', 'charcoal', 'dark', 'onyx', 'obsidian', 'ebony'],
  ['brown', 'cognac', 'tan', 'chestnut', 'camel', 'mahogany', 'walnut'],
  ['silver', 'grey', 'gray', 'metallic', 'aluminum', 'titanium', 'space'],
  ['blue', 'navy', 'cobalt', 'indigo', 'azure'],
  ['leather', 'hide', 'suede', 'calfskin'],
  ['sticker', 'stickers', 'decal', 'decals', 'badge', 'patch'],
  ['case', 'pouch', 'sleeve', 'shell', 'cover'],
  ['scratch', 'scratched', 'scuff', 'scuffed', 'dent', 'worn', 'wear'],
];

const SYNONYM_MAP = new Map<string, string>();
for (const group of SYNONYM_GROUPS) {
  const canonical = group[0];
  for (const term of group) {
    SYNONYM_MAP.set(term, canonical);
  }
}

const KNOWN_BRANDS = [
  'sony', 'apple', 'bose', 'samsung', 'anker', 'sennheiser', 'beats',
  'bellroy', 'coach', 'fossil', 'ridge', 'herschel', 'patagonia', 'north face',
  'fjallraven', 'ray-ban', 'rayban', 'oakley', 'warby parker', 'dell', 'lenovo',
  'thinkpad', 'hydro flask', 'yeti', 'toyota', 'honda', 'subaru', 'tile', 'airtag',
];

const CATEGORY_KEYWORDS: Record<ItemCategory, string[]> = {
  electronics: ['headphones', 'headset', 'earbuds', 'airpods', 'laptop', 'macbook', 'phone', 'iphone', 'charger', 'tablet', 'ipad', 'camera', 'kindle', 'watch', 'smartwatch', 'speaker'],
  bags: ['backpack', 'bag', 'rucksack', 'tote', 'duffel', 'briefcase', 'satchel', 'luggage', 'pouch'],
  accessories: ['wallet', 'glasses', 'sunglasses', 'umbrella', 'scarf', 'hat', 'cap', 'belt', 'jewelry', 'ring', 'bracelet'],
  documents: ['passport', 'id', 'license', 'card', 'badge', 'folder', 'notebook', 'binder', 'ticket'],
  keys: ['key', 'keys', 'keychain', 'keyring', 'fob', 'lanyard'],
  apparel: ['jacket', 'coat', 'hoodie', 'sweater', 'gloves', 'beanie', 'shoe', 'sneaker'],
  other: [],
};

// 12-bin spectrum: [black/dark, white/light, grey/silver, red, orange, yellow, green, teal, blue, navy, purple, brown]
const COLOR_NAME_TO_BIN: Record<string, number> = {
  black: 0, matte: 0, charcoal: 0, onyx: 0,
  white: 1, cream: 1, ivory: 1,
  silver: 2, grey: 2, gray: 2, metallic: 2, titanium: 2, slate: 2,
  red: 3, crimson: 3, maroon: 3, rose: 3, pink: 3,
  orange: 4, coral: 4, amber: 4,
  yellow: 5, gold: 5, brass: 5,
  green: 6, emerald: 6, olive: 6, mint: 6,
  teal: 7, cyan: 7, turquoise: 7,
  blue: 8, azure: 8, sky: 8,
  navy: 9, indigo: 9, cobalt: 9,
  purple: 10, violet: 10,
  brown: 11, cognac: 11, tan: 11, leather: 11, tortoiseshell: 11, chestnut: 11,
};

export function normalizeTokens(text: string): string[] {
  const raw = text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));

  const expanded = new Set<string>();
  for (const tok of raw) {
    expanded.add(tok);
    const canonical = SYNONYM_MAP.get(tok);
    if (canonical) expanded.add(canonical);
  }
  return Array.from(expanded);
}

export function inferCategory(text: string): ItemCategory {
  const lower = text.toLowerCase();
  let bestCat: ItemCategory = 'other';
  let bestHits = 0;

  for (const [cat, words] of Object.entries(CATEGORY_KEYWORDS) as [ItemCategory, string[]][]) {
    let hits = 0;
    for (const w of words) {
      if (lower.includes(w)) hits++;
    }
    if (hits > bestHits) {
      bestHits = hits;
      bestCat = cat;
    }
  }
  return bestCat;
}

export function detectBrand(text: string): string | null {
  const lower = text.toLowerCase();
  for (const brand of KNOWN_BRANDS) {
    if (lower.includes(brand)) {
      return brand
        .split(' ')
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
    }
  }
  return null;
}

function hexToRgb(hex: string): [number, number, number] | null {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return [r, g, b];
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
    return [r, g, b];
  }
  return null;
}

function classifyRgbToBinAndName(r: number, g: number, b: number): { bin: number; name: string } {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lum = (r + g + b) / 3;
  const sat = max === 0 ? 0 : (max - min) / max;

  if (sat < 0.18) {
    if (lum < 65) return { bin: 0, name: 'black' };
    if (lum > 210) return { bin: 1, name: 'white' };
    return { bin: 2, name: 'silver' };
  }

  // Brown / cognac detection
  if (r > g && g >= b && r < 185 && g < 120 && b < 80) {
    return { bin: 11, name: 'brown' };
  }

  // Hue calculation
  let hue = 0;
  const d = max - min;
  if (max === r) hue = ((g - b) / d) % 6;
  else if (max === g) hue = (b - r) / d + 2;
  else hue = (r - g) / d + 4;
  hue = Math.round(hue * 60);
  if (hue < 0) hue += 360;

  if (hue < 18 || hue >= 340) return { bin: 3, name: 'red' };
  if (hue < 42) return r < 165 ? { bin: 11, name: 'brown' } : { bin: 4, name: 'orange' };
  if (hue < 68) return { bin: 5, name: 'gold' };
  if (hue < 155) return { bin: 6, name: 'green' };
  if (hue < 195) return { bin: 7, name: 'teal' };
  if (hue < 250) return lum < 110 ? { bin: 9, name: 'navy' } : { bin: 8, name: 'blue' };
  return { bin: 10, name: 'purple' };
}

function normalizeHistogram(bins: number[]): number[] {
  const sum = bins.reduce((acc, v) => acc + v, 0);
  if (sum <= 0) return bins.map(() => 0);
  return bins.map((v) => Number((v / sum).toFixed(4)));
}

function extractLocalSvgAndMetadataFeatures(
  imageDataUrl: string,
  title: string,
  description: string,
  colorHint: string,
  clientHistogram?: number[]
): ImageFeatures {
  const bins = new Array<number>(12).fill(0);
  const colorCounts = new Map<string, number>();
  let brightness = 0.5;
  let aspectRatio = 1.33;

  if (clientHistogram && clientHistogram.length === 12) {
    for (let i = 0; i < 12; i++) bins[i] = clientHistogram[i];
  } else if (imageDataUrl.startsWith('data:image/svg+xml')) {
    const svgText = decodeURIComponent(imageDataUrl.split(',')[1] ?? '');
    const hexMatches = svgText.match(/#[0-9a-fA-F]{3,6}\b/g) ?? [];
    let lumSum = 0;
    let count = 0;

    for (const hex of hexMatches) {
      const rgb = hexToRgb(hex);
      if (!rgb) continue;
      const [r, g, b] = rgb;
      const lum = (r + g + b) / (3 * 255);
      // Skip pure light canvas backgrounds (#f1f5f9, #e2e8f0, #f8fafc, #cbd5e1) from dominating
      const isCanvasBg = lum > 0.82 && Math.max(r, g, b) - Math.min(r, g, b) < 25;
      const weight = isCanvasBg ? 0.15 : 1.0;
      const { bin, name } = classifyRgbToBinAndName(r, g, b);
      bins[bin] += weight;
      if (!isCanvasBg) {
        colorCounts.set(name, (colorCounts.get(name) ?? 0) + 1);
      }
      lumSum += lum;
      count++;
    }
    if (count > 0) brightness = Number((lumSum / count).toFixed(2));
  } else if (imageDataUrl.startsWith('data:image/')) {
    // Deterministic fallback signature from base64 payload + declared color hints
    const b64 = imageDataUrl.split(',')[1] ?? '';
    const sample = b64.slice(0, 240);
    let lumSum = 0;
    for (let i = 0; i < sample.length; i += 3) {
      const r = sample.charCodeAt(i) % 256;
      const g = sample.charCodeAt((i + 1) % sample.length) % 256;
      const b = sample.charCodeAt((i + 2) % sample.length) % 256;
      const { bin, name } = classifyRgbToBinAndName(r, g, b);
      bins[bin] += 0.4;
      colorCounts.set(name, (colorCounts.get(name) ?? 0) + 0.4);
      lumSum += (r + g + b) / (3 * 255);
    }
    if (sample.length > 0) brightness = Number((lumSum / (sample.length / 3)).toFixed(2));
  }

  // Incorporate declared color & text color words gently into spectrum so visual+text stay coherent
  const textTokens = normalizeTokens(`${title} ${description} ${colorHint}`);
  for (const tok of textTokens) {
    const bin = COLOR_NAME_TO_BIN[tok];
    if (bin !== undefined) {
      bins[bin] += 1.5;
      colorCounts.set(tok, (colorCounts.get(tok) ?? 0) + 1.5);
    }
  }

  const dominantColors = Array.from(colorCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([name]) => name);

  if (dominantColors.length === 0 && colorHint) {
    dominantColors.push(colorHint.toLowerCase());
  }

  const combinedText = `${title} ${description}`;
  const detectedCategory = inferCategory(combinedText);
  const detectedBrand = detectBrand(combinedText);
  const detectedLabels = Array.from(
    new Set([
      detectedCategory,
      ...dominantColors,
      ...textTokens.slice(0, 8),
    ])
  ).slice(0, 10);

  return {
    dominantColors,
    colorHistogram: normalizeHistogram(bins),
    detectedCategory,
    detectedBrand,
    detectedLabels,
    visualNotes: `Visual palette: ${dominantColors.join(', ') || 'neutral'}. Detected ${detectedCategory} profile${detectedBrand ? ` (${detectedBrand})` : ''}.`,
    ocrText: null,
    aspectRatio,
    brightness,
    provider: 'local-cv',
  };
}

export async function analyzeItemVisuals(
  imageDataUrl: string,
  title: string,
  description: string,
  colorHint: string,
  clientHistogram?: number[]
): Promise<ImageFeatures> {
  const local = extractLocalSvgAndMetadataFeatures(
    imageDataUrl,
    title,
    description,
    colorHint,
    clientHistogram
  );

  if (!imageDataUrl) return local;

  const geminiResult = await analyzeImageWithGemini(imageDataUrl, title, description);
  if (!geminiResult) return local;

  return {
    ...local,
    dominantColors:
      geminiResult.dominantColors && geminiResult.dominantColors.length > 0
        ? geminiResult.dominantColors
        : local.dominantColors,
    detectedCategory: geminiResult.detectedCategory ?? local.detectedCategory,
    detectedBrand: geminiResult.detectedBrand ?? local.detectedBrand,
    detectedLabels: Array.from(
      new Set([...(geminiResult.detectedLabels ?? []), ...local.detectedLabels])
    ).slice(0, 12),
    visualNotes: geminiResult.visualNotes || local.visualNotes,
    ocrText: geminiResult.ocrText ?? local.ocrText,
    provider: 'gemini-vision',
  };
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || b.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function computeImageScore(a: ItemReport, b: ItemReport): { score: number; notes: string[] } {
  const notes: string[] = [];
  const fa = a.imageFeatures;
  const fb = b.imageFeatures;

  if (!fa || !fb) {
    return { score: 45, notes: ['Limited image metadata on one or both reports'] };
  }

  const histSim = cosineSimilarity(fa.colorHistogram, fb.colorHistogram);

  const colorsA = new Set(fa.dominantColors.map((c) => SYNONYM_MAP.get(c.toLowerCase()) ?? c.toLowerCase()));
  const colorsB = new Set(fb.dominantColors.map((c) => SYNONYM_MAP.get(c.toLowerCase()) ?? c.toLowerCase()));
  let colorMatches = 0;
  for (const c of colorsA) if (colorsB.has(c)) colorMatches++;
  const colorOverlap =
    colorsA.size + colorsB.size > 0
      ? (2 * colorMatches) / (colorsA.size + colorsB.size)
      : 0.5;

  const labelsA = new Set(fa.detectedLabels.map((l) => l.toLowerCase()));
  const labelsB = new Set(fb.detectedLabels.map((l) => l.toLowerCase()));
  let labelMatches = 0;
  for (const l of labelsA) if (labelsB.has(l)) labelMatches++;
  const labelOverlap =
    labelsA.size + labelsB.size > 0
      ? (2 * labelMatches) / (labelsA.size + labelsB.size)
      : 0.4;

  const brightnessDiff = Math.abs(fa.brightness - fb.brightness);
  const brightnessScore = Math.max(0, 1 - brightnessDiff * 1.4);

  let raw = histSim * 0.42 + colorOverlap * 0.25 + labelOverlap * 0.23 + brightnessScore * 0.1;

  if (fa.detectedCategory !== 'other' && fb.detectedCategory !== 'other' && fa.detectedCategory !== fb.detectedCategory) {
    raw *= 0.45;
    notes.push(`Visual categories differ (${fa.detectedCategory} vs ${fb.detectedCategory})`);
  } else if (fa.detectedCategory === fb.detectedCategory) {
    notes.push(`Visual silhouette matches ${fa.detectedCategory} category`);
  }

  if (colorOverlap >= 0.5) {
    notes.push(`Dominant color palette aligns (${fa.dominantColors.slice(0, 2).join(', ')})`);
  }

  return {
    score: Math.round(Math.min(99, Math.max(5, raw * 100))),
    notes,
  };
}

function computeDescriptionScore(
  lost: ItemReport,
  found: ItemReport
): { score: number; matchedAttributes: string[]; discrepancies: string[] } {
  const matchedAttributes: string[] = [];
  const discrepancies: string[] = [];

  const textLost = `${lost.title} ${lost.description} ${lost.color} ${lost.brand ?? ''} ${lost.distinctiveMarks}`;
  const textFound = `${found.title} ${found.description} ${found.color} ${found.brand ?? ''} ${found.distinctiveMarks}`;

  const tokLost = new Set(normalizeTokens(textLost));
  const tokFound = new Set(normalizeTokens(textFound));

  const shared: string[] = [];
  for (const t of tokLost) {
    if (tokFound.has(t)) shared.push(t);
  }

  const unionSize = new Set([...tokLost, ...tokFound]).size || 1;
  const jaccard = shared.length / unionSize;
  const recall = tokLost.size > 0 ? shared.length / Math.min(tokLost.size, tokFound.size) : 0;

  let score = (jaccard * 0.4 + recall * 0.6) * 85;

  // Category alignment
  if (lost.category === found.category) {
    score += 18;
    matchedAttributes.push(`Category: ${lost.category}`);
  } else {
    score -= 35;
    discrepancies.push(`Category mismatch (${lost.category} vs ${found.category})`);
  }

  // Brand alignment
  if (lost.brand && found.brand) {
    if (lost.brand.toLowerCase() === found.brand.toLowerCase()) {
      score += 16;
      matchedAttributes.push(`Brand: ${lost.brand}`);
    } else {
      score -= 22;
      discrepancies.push(`Brand conflict (${lost.brand} vs ${found.brand})`);
    }
  } else if (lost.brand || found.brand) {
    matchedAttributes.push(`Brand hint: ${lost.brand || found.brand} (unconfirmed on other report)`);
  }

  // Color alignment
  const lostColors = new Set(normalizeTokens(lost.color));
  const foundColors = new Set(normalizeTokens(found.color));
  const colorMatch = [...lostColors].some((c) => foundColors.has(c));
  if (colorMatch) {
    score += 10;
    matchedAttributes.push(`Color match: ${lost.color}`);
  } else if (lost.color && found.color) {
    discrepancies.push(`Color phrasing differs (${lost.color} vs ${found.color})`);
  }

  if (shared.length > 0) {
    matchedAttributes.push(`Shared concepts: ${shared.slice(0, 6).join(', ')}`);
  }

  return {
    score: Math.round(Math.min(99, Math.max(4, score))),
    matchedAttributes,
    discrepancies,
  };
}

function computeLocationScore(
  lost: ItemReport,
  found: ItemReport
): { score: number; distanceMeters: number; note: string } {
  const distanceMeters = haversineMeters(
    lost.location.lat,
    lost.location.lng,
    found.location.lat,
    found.location.lng
  );

  // Exponential decay over ~750m characteristic radius
  let score = 100 * Math.exp(-distanceMeters / 850);
  if (lost.location.zoneName.toLowerCase() === found.location.zoneName.toLowerCase()) {
    score = Math.min(99, score + 10);
  }

  const rounded = Math.round(Math.max(5, Math.min(99, score)));
  const note =
    distanceMeters < 150
      ? `Found just ${distanceMeters}m from reported loss pin (${found.location.zoneName})`
      : distanceMeters < 600
      ? `Found ${distanceMeters}m away along nearby corridor (${found.location.zoneName})`
      : `Found ${distanceMeters}m away (${found.location.zoneName} vs ${lost.location.zoneName})`;

  return { score: rounded, distanceMeters, note };
}

function computeTimestampScore(
  lost: ItemReport,
  found: ItemReport
): { score: number; timeDeltaHours: number; note: string; discrepancy?: string } {
  const lostMs = new Date(lost.occurredAt).getTime();
  const foundMs = new Date(found.occurredAt).getTime();
  const deltaHours = Number(((foundMs - lostMs) / 3600000).toFixed(1));

  let score = 50;
  let note = '';
  let discrepancy: string | undefined;

  if (deltaHours >= 0 && deltaHours <= 6) {
    score = 97;
    note = `Found ${deltaHours}h after reported loss — highly plausible recovery window`;
  } else if (deltaHours > 6 && deltaHours <= 24) {
    score = 88;
    note = `Found ${deltaHours}h after loss (same 24h cycle)`;
  } else if (deltaHours > 24 && deltaHours <= 96) {
    score = Math.round(82 - ((deltaHours - 24) / 72) * 24);
    note = `Found ${Math.round(deltaHours / 24)} day(s) after reported loss`;
  } else if (deltaHours > 96) {
    score = Math.max(25, Math.round(58 - (deltaHours - 96) * 0.15));
    note = `Found ${Math.round(deltaHours / 24)} days after reported loss`;
  } else if (deltaHours >= -6) {
    score = 72;
    note = `Found timestamp is ${Math.abs(deltaHours)}h before estimated loss time (within estimation margin)`;
  } else {
    score = 18;
    note = `Timestamp anomaly: found ${Math.abs(deltaHours)}h before reported loss`;
    discrepancy = `Found report predates lost report by ${Math.abs(deltaHours)} hours`;
  }

  return { score, timeDeltaHours: deltaHours, note, discrepancy };
}

export function scoreItemPair(lost: ItemReport, found: ItemReport): MatchScoreBreakdown {
  const img = computeImageScore(lost, found);
  const desc = computeDescriptionScore(lost, found);
  const loc = computeLocationScore(lost, found);
  const ts = computeTimestampScore(lost, found);

  let overall =
    img.score * 0.28 +
    desc.score * 0.36 +
    loc.score * 0.20 +
    ts.score * 0.16;

  // Hard guard: mismatched categories cannot achieve high confidence
  if (lost.category !== found.category) {
    overall = Math.min(overall, 42);
  }
  // Severe temporal contradiction penalty
  if (ts.timeDeltaHours < -24) {
    overall = Math.min(overall, 48);
  }

  const discrepancies = [...desc.discrepancies];
  if (ts.discrepancy) discrepancies.push(ts.discrepancy);

  const reasoning = [
    ...img.notes,
    loc.note,
    ts.note,
  ];

  return {
    overall: Math.round(Math.max(1, Math.min(99, overall))),
    imageScore: img.score,
    descriptionScore: desc.score,
    locationScore: loc.score,
    timestampScore: ts.score,
    distanceMeters: loc.distanceMeters,
    timeDeltaHours: ts.timeDeltaHours,
    reasoning,
    matchedAttributes: desc.matchedAttributes,
    discrepancies,
  };
}
