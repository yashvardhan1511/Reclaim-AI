import type {
  AgentTraceEvent,
  ItemMatch,
  ItemReport,
  MapZone,
  NotificationItem,
  PlatformSettings,
  UserPersona,
} from '../shared/types.js';

export interface BootstrapPayload {
  users: UserPersona[];
  items: ItemReport[];
  matches: ItemMatch[];
  notifications: NotificationItem[];
  traces: AgentTraceEvent[];
  zones: MapZone[];
  settings: PlatformSettings;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  bootstrap(viewerId: string) {
    return requestJson<BootstrapPayload>(`/api/bootstrap?viewerId=${encodeURIComponent(viewerId)}`);
  },

  createItem(payload: Record<string, unknown>) {
    return requestJson<{ item: ItemReport; newMatches: ItemMatch[]; workflowRunId: string }>(
      '/api/items',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  runScan(viewerId: string) {
    return requestJson<{ count: number; newMatches: ItemMatch[] }>(
      `/api/agent/scan?viewerId=${encodeURIComponent(viewerId)}`,
      { method: 'POST' }
    );
  },

  submitVerification(
    matchId: string,
    viewerId: string,
    answers: Array<{ questionId: string; answer: string }>
  ) {
    return requestJson<{ match: ItemMatch }>(
      `/api/matches/${encodeURIComponent(matchId)}/verify?viewerId=${encodeURIComponent(viewerId)}`,
      {
        method: 'POST',
        body: JSON.stringify({ answers }),
      }
    );
  },

  selectSlot(matchId: string, viewerId: string, slot: string, hubId?: string) {
    return requestJson<{ match: ItemMatch }>(
      `/api/matches/${encodeURIComponent(matchId)}/recovery/slot?viewerId=${encodeURIComponent(viewerId)}`,
      {
        method: 'POST',
        body: JSON.stringify({ slot, hubId }),
      }
    );
  },

  sendRecoveryMessage(matchId: string, viewerId: string, senderId: string, text: string) {
    return requestJson<{ match: ItemMatch }>(
      `/api/matches/${encodeURIComponent(matchId)}/recovery/message?viewerId=${encodeURIComponent(viewerId)}`,
      {
        method: 'POST',
        body: JSON.stringify({ senderId, text }),
      }
    );
  },

  confirmHandover(matchId: string, viewerId: string, pin: string) {
    return requestJson<{ match: ItemMatch }>(
      `/api/matches/${encodeURIComponent(matchId)}/recovery/confirm?viewerId=${encodeURIComponent(viewerId)}`,
      {
        method: 'POST',
        body: JSON.stringify({ pin }),
      }
    );
  },

  markNotificationRead(id: string) {
    return requestJson<{ ok: boolean }>(`/api/notifications/${encodeURIComponent(id)}/read`, {
      method: 'POST',
    });
  },

  markAllRead(userId: string) {
    return requestJson<{ ok: boolean }>('/api/notifications/read-all', {
      method: 'POST',
      body: JSON.stringify({ userId }),
    });
  },

  saveGeminiKey(apiKey: string | null) {
    return requestJson<{ geminiConfigured: boolean; activeModel: string }>(
      '/api/settings/gemini',
      {
        method: 'POST',
        body: JSON.stringify({ apiKey }),
      }
    );
  },
};

function classifyRgbToBin(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lum = (r + g + b) / 3;
  const sat = max === 0 ? 0 : (max - min) / max;
  if (sat < 0.18) {
    if (lum < 65) return 0;
    if (lum > 210) return 1;
    return 2;
  }
  if (r > g && g >= b && r < 185 && g < 120 && b < 80) return 11;
  const d = max - min;
  let hue = 0;
  if (max === r) hue = ((g - b) / d) % 6;
  else if (max === g) hue = (b - r) / d + 2;
  else hue = (r - g) / d + 4;
  hue = Math.round(hue * 60);
  if (hue < 0) hue += 360;
  if (hue < 18 || hue >= 340) return 3;
  if (hue < 42) return r < 165 ? 11 : 4;
  if (hue < 68) return 5;
  if (hue < 155) return 6;
  if (hue < 195) return 7;
  if (hue < 250) return lum < 110 ? 9 : 8;
  return 10;
}

// Resizes uploaded raster image & computes a real 12-bin pixel color histogram in-browser
export async function processUploadedImageFile(
  file: File
): Promise<{ dataUrl: string; histogram: number[] }> {
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });

  if (file.type === 'image/svg+xml') {
    return { dataUrl: rawUrl, histogram: [] };
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 480;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve({ dataUrl: rawUrl, histogram: [] });
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      const pixels = ctx.getImageData(0, 0, w, h).data;
      const bins = new Array<number>(12).fill(0);
      for (let i = 0; i < pixels.length; i += 16) {
        if (pixels[i + 3] < 128) continue;
        const bin = classifyRgbToBin(pixels[i], pixels[i + 1], pixels[i + 2]);
        bins[bin] += 1;
      }
      const sum = bins.reduce((a, b) => a + b, 0) || 1;
      const normalized = bins.map((v) => Number((v / sum).toFixed(4)));
      const compressed = canvas.toDataURL('image/jpeg', 0.82);
      resolve({ dataUrl: compressed, histogram: normalized });
    };
    img.onerror = () => resolve({ dataUrl: rawUrl, histogram: [] });
    img.src = rawUrl;
  });
}
