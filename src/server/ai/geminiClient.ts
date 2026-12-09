import type { ImageFeatures, ItemCategory } from '../../shared/types.js';

let runtimeGeminiKey: string | null = null;
const DEFAULT_MODEL = 'gemini-2.5-flash';

export function setRuntimeGeminiKey(key: string | null): void {
  runtimeGeminiKey = key && key.trim().length > 0 ? key.trim() : null;
}

export function getActiveGeminiKey(): string | null {
  return runtimeGeminiKey || process.env.GEMINI_API_KEY || null;
}

export function isGeminiConfigured(): boolean {
  return Boolean(getActiveGeminiKey());
}

export function getActiveModelName(): string {
  return isGeminiConfigured() ? DEFAULT_MODEL : 'Reclaim-Local Multimodal v2';
}

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

async function callGeminiJson<T>(parts: Array<Record<string, unknown>>): Promise<T | null> {
  const apiKey = getActiveGeminiKey();
  if (!apiKey) return null;

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${DEFAULT_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: {
            temperature: 0.2,
            responseMimeType: 'application/json',
          },
        }),
      }
    );

    if (!response.ok) {
      return null;
    }

    const json = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) return null;
    return JSON.parse(rawText) as T;
  } catch {
    return null;
  }
}

export async function analyzeImageWithGemini(
  imageDataUrl: string,
  title: string,
  description: string
): Promise<Partial<ImageFeatures> | null> {
  const parsed = parseDataUrl(imageDataUrl);
  const parts: Array<Record<string, unknown>> = [
    {
      text: `Analyze this lost/found item report and image. Return JSON with fields:
{
  "dominantColors": string[],
  "detectedCategory": "electronics" | "bags" | "accessories" | "documents" | "keys" | "apparel" | "other",
  "detectedBrand": string | null,
  "detectedLabels": string[],
  "visualNotes": string,
  "ocrText": string | null
}
Item title: "${title}"
Item description: "${description}"`,
    },
  ];

  // Gemini multimodal accepts raster images (png/jpeg/webp); for SVG pass decoded text
  if (parsed && !parsed.mimeType.includes('svg')) {
    parts.push({
      inlineData: {
        mimeType: parsed.mimeType,
        data: parsed.data,
      },
    });
  } else if (imageDataUrl.startsWith('data:image/svg+xml')) {
    const svgSnippet = decodeURIComponent(imageDataUrl.split(',')[1] ?? '').slice(0, 1500);
    parts.push({ text: `Vector illustration markup: ${svgSnippet}` });
  }

  const result = await callGeminiJson<{
    dominantColors?: string[];
    detectedCategory?: ItemCategory;
    detectedBrand?: string | null;
    detectedLabels?: string[];
    visualNotes?: string;
    ocrText?: string | null;
  }>(parts);

  if (!result) return null;
  return {
    dominantColors: result.dominantColors ?? [],
    detectedCategory: result.detectedCategory,
    detectedBrand: result.detectedBrand ?? null,
    detectedLabels: result.detectedLabels ?? [],
    visualNotes: result.visualNotes ?? '',
    ocrText: result.ocrText ?? null,
    provider: 'gemini-vision',
  };
}

export async function verifyAnswerWithGemini(
  question: string,
  expectedAnswer: string,
  userAnswer: string
): Promise<{ score: number; verdict: 'pass' | 'partial' | 'fail'; rationale: string } | null> {
  const result = await callGeminiJson<{
    score: number;
    verdict: 'pass' | 'partial' | 'fail';
    rationale: string;
  }>([
    {
      text: `You are an autonomous Lost & Found ownership verification agent.
Evaluate whether the claimant's answer matches the confidential ground-truth fact about the found item.
Be fair to paraphrasing and synonyms, but strict against generic guesses or contradictions.
Do NOT reveal the ground-truth fact verbatim in your rationale.
Return JSON: { "score": number (0..100), "verdict": "pass" | "partial" | "fail", "rationale": string }

Verification Question: "${question}"
Confidential Ground Truth: "${expectedAnswer}"
Claimant Answer: "${userAnswer}"`,
    },
  ]);

  if (!result || typeof result.score !== 'number') return null;
  return {
    score: Math.max(0, Math.min(100, Math.round(result.score))),
    verdict: result.verdict,
    rationale: result.rationale,
  };
}
