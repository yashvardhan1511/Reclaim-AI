import React, { useState } from 'react';
import {
  Camera,
  Check,
  Lock,
  Sparkles,
  Upload,
  Wand2,
} from 'lucide-react';
import type { ItemCategory, ItemType, MapZone, UserPersona } from '../../shared/types.js';
import { SAMPLE_IMAGE_OPTIONS, SAMPLE_IMAGES } from '../../shared/sampleImages.js';
import { api, processUploadedImageFile } from '../api.js';
import { InteractiveMap } from './InteractiveMap.js';

interface ReportItemFormProps {
  zones: MapZone[];
  currentUser: UserPersona;
  onSubmitted: (matchId?: string) => Promise<void>;
  onToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

const CATEGORIES: Array<{ value: ItemCategory; label: string }> = [
  { value: 'electronics', label: 'Electronics & Audio' },
  { value: 'bags', label: 'Bags & Backpacks' },
  { value: 'accessories', label: 'Wallets & Accessories' },
  { value: 'keys', label: 'Keys & Fobs' },
  { value: 'documents', label: 'IDs & Documents' },
  { value: 'apparel', label: 'Apparel & Outerwear' },
  { value: 'other', label: 'Other' },
];

function toLocalDateTimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

export const ReportItemForm: React.FC<ReportItemFormProps> = ({
  zones,
  currentUser,
  onSubmitted,
  onToast,
}) => {
  const defaultZone = zones.find((z) => z.name === currentUser.defaultZone) ?? zones[0];

  const [type, setType] = useState<ItemType>('found');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ItemCategory>('electronics');
  const [brand, setBrand] = useState('');
  const [color, setColor] = useState('');
  const [description, setDescription] = useState('');
  const [distinctiveMarks, setDistinctiveMarks] = useState('');
  const [secretQuestion, setSecretQuestion] = useState('');
  const [secretFact, setSecretFact] = useState('');
  const [imageDataUrl, setImageDataUrl] = useState(SAMPLE_IMAGES.laptop);
  const [histogram, setHistogram] = useState<number[]>([]);
  const [pin, setPin] = useState<{ lat: number; lng: number; zoneName: string }>({
    lat: defaultZone.lat,
    lng: defaultZone.lng,
    zoneName: defaultZone.name,
  });
  const [venueDetail, setVenueDetail] = useState('');
  const [occurredAt, setOccurredAt] = useState(() => toLocalDateTimeInput(new Date()));
  const [submitting, setSubmitting] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const processed = await processUploadedImageFile(file);
      setImageDataUrl(processed.dataUrl);
      setHistogram(processed.histogram);
      onToast(
        `Image processed (${processed.histogram.length ? '12-bin color signature extracted' : 'ready'})`,
        'info'
      );
    } catch {
      onToast('Could not read uploaded image', 'error');
    }
  };

  const applyLaptopMatchPreset = () => {
    const cafe = zones.find((z) => z.id === 'roastery-cafe') ?? zones[0];
    setType('found');
    setTitle('Silver 14-inch Laptop with Rocket & Leaf Stickers');
    setCategory('electronics');
    setBrand('Apple');
    setColor('Silver');
    setDescription(
      'Found a silver 14-inch MacBook laptop unattended on the outside wooden patio bench. Turned it in for safe keeping.'
    );
    setDistinctiveMarks(
      'Blue geometric rocket sticker, green leaf decal, and orange circle sticker on lid'
    );
    setSecretQuestion('Which specific sticker shapes or colors are on the laptop lid?');
    setSecretFact('Blue rocket triangle sticker, green leaf sticker, and orange circle decal');
    setImageDataUrl(SAMPLE_IMAGES.laptop);
    setHistogram([]);
    setPin({ lat: cafe.lat + 0.0001, lng: cafe.lng - 0.0001, zoneName: cafe.name });
    setVenueDetail('Outdoor patio bench near Market Walk');
    setOccurredAt(toLocalDateTimeInput(new Date(Date.now() - 3600000)));
    onToast('Loaded Found Laptop preset — submit as Maya or Jordan to watch AI auto-match!', 'info');
  };

  const applyBackpackMatchPreset = () => {
    const union = zones.find((z) => z.id === 'student-union') ?? zones[0];
    setType('found');
    setTitle('Dark Navy Commuter Backpack with Orange Clip');
    setCategory('bags');
    setBrand('Herschel');
    setColor('Navy Blue');
    setDescription(
      'Found a navy canvas backpack tucked under a corner booth in the food court area.'
    );
    setDistinctiveMarks('Orange aluminum carabiner clipped to right strap and silver reflective strip');
    setSecretQuestion('What color carabiner clip is attached to the side strap?');
    setSecretFact('Orange aluminum carabiner on the right strap');
    setImageDataUrl(SAMPLE_IMAGES.backpack);
    setHistogram([]);
    setPin({ lat: union.lat, lng: union.lng + 0.0002, zoneName: union.name });
    setVenueDetail('Corner booth near food court');
    setOccurredAt(toLocalDateTimeInput(new Date(Date.now() - 2 * 3600000)));
    onToast('Loaded Found Backpack preset!', 'info');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) {
      onToast('Please enter both a title and description.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const hiddenTraits =
        type === 'found' && secretFact.trim()
          ? [
              {
                id: `ht_${Date.now()}`,
                category: 'markings' as const,
                questionHint:
                  secretQuestion.trim() ||
                  'Describe the unique secret detail or marking on this item.',
                secretFact: secretFact.trim(),
              },
            ]
          : undefined;

      const res = await api.createItem({
        type,
        reporterId: currentUser.id,
        reporterName: currentUser.name,
        title: title.trim(),
        description: description.trim(),
        category,
        brand: brand.trim() || null,
        color: color.trim() || 'Unspecified',
        distinctiveMarks: distinctiveMarks.trim(),
        hiddenTraits,
        imageDataUrl,
        clientHistogram: histogram.length === 12 ? histogram : undefined,
        location: {
          lat: pin.lat,
          lng: pin.lng,
          zoneName: pin.zoneName,
          venueDetail: venueDetail.trim(),
        },
        occurredAt: new Date(occurredAt).toISOString(),
      });

      if (res.newMatches.length > 0) {
        onToast(
          `Autonomous Agent matched your report with ${res.newMatches.length} candidate(s) (${res.newMatches[0].scores.overall}% score)!`,
          'success'
        );
        await onSubmitted(res.newMatches[0].id);
      } else {
        onToast('Report ingested and indexed by Reclaim AI. Monitoring for future matches.', 'success');
        await onSubmitted();
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Submission failed', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50/70 px-4 py-3">
        <div className="flex items-center gap-2 text-xs text-blue-900">
          <Wand2 className="h-4 w-4 text-blue-600" />
          <span>
            <strong>Live Agent Demo:</strong> Test autonomous matching against existing open reports:
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={applyLaptopMatchPreset}
            className="rounded-lg border border-blue-300 bg-white px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
          >
            + Found Laptop (Matches Alex)
          </button>
          <button
            type="button"
            onClick={applyBackpackMatchPreset}
            className="rounded-lg border border-blue-300 bg-white px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
          >
            + Found Backpack (Matches Jordan)
          </button>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="grid grid-cols-1 gap-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:grid-cols-12"
      >
        <div className="space-y-4 lg:col-span-7">
          <div className="flex items-center gap-2 rounded-xl bg-slate-100 p-1">
            {(['lost', 'found'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setType(t)}
                className={`flex-1 rounded-lg py-2 text-sm font-bold capitalize transition ${
                  type === t
                    ? t === 'lost'
                      ? 'bg-rose-600 text-white shadow-xs'
                      : 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                I {t === 'lost' ? 'Lost' : 'Found'} an Item
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="text-xs font-semibold text-slate-700">Item Title *</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Space Silver MacBook Pro 14-inch"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ItemCategory)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700">Brand (optional)</label>
              <input
                type="text"
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="e.g. Apple, Sony, Bellroy"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700">Primary Color</label>
              <input
                type="text"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                placeholder="e.g. Matte Black, Silver, Cognac"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700">When Lost / Found</label>
              <input
                type="datetime-local"
                value={occurredAt}
                onChange={(e) => setOccurredAt(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700">Detailed Description *</label>
            <textarea
              rows={3}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe appearance, model, case, condition, and circumstances..."
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700">
              Distinctive Markings / Stickers / Accessories
            </label>
            <input
              type="text"
              value={distinctiveMarks}
              onChange={(e) => setDistinctiveMarks(e.target.value)}
              placeholder="e.g. Tiny red scratch on corner, blue rocket sticker, brass key tag"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>

          {type === 'found' && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
                <Lock className="h-3.5 w-3.5" /> Confidential Ownership Verification Seed (Hidden from Public)
              </div>
              <p className="mt-0.5 text-[11px] text-amber-800">
                The AI Agent uses this hidden detail to quiz claimants before sharing pickup info.
              </p>
              <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  value={secretQuestion}
                  onChange={(e) => setSecretQuestion(e.target.value)}
                  placeholder="Optional question prompt (e.g. Lockscreen wallpaper?)"
                  className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs focus:outline-none"
                />
                <input
                  type="text"
                  value={secretFact}
                  onChange={(e) => setSecretFact(e.target.value)}
                  placeholder="Confidential answer (e.g. Golden retriever photo)"
                  className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs focus:outline-none"
                />
              </div>
            </div>
          )}
        </div>

        <div className="space-y-4 lg:col-span-5">
          <div>
            <label className="text-xs font-semibold text-slate-700">Item Photo & Visual Analysis</label>
            <div className="mt-1.5 flex items-center gap-3">
              <img
                src={imageDataUrl}
                alt="Preview"
                className="h-24 w-32 rounded-xl border border-slate-200 bg-slate-50 object-cover"
              />
              <div className="flex-1 space-y-2">
                <label className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                  <Upload className="h-3.5 w-3.5" /> Upload Photo (PNG/JPG)
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>
                <div className="flex items-center gap-1 text-[11px] text-slate-500">
                  <Camera className="h-3 w-3" /> Or pick a sample item visual below:
                </div>
              </div>
            </div>

            <div className="mt-2 grid grid-cols-3 gap-1.5">
              {SAMPLE_IMAGE_OPTIONS.map((opt) => {
                const selected = imageDataUrl === opt.url;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setImageDataUrl(opt.url);
                      setHistogram([]);
                    }}
                    className={`relative overflow-hidden rounded-lg border p-1 text-left transition ${
                      selected
                        ? 'border-blue-600 bg-blue-50 ring-1 ring-blue-600'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <img src={opt.url} alt={opt.label} className="h-10 w-full rounded object-cover" />
                    <div className="mt-0.5 truncate text-[10px] font-medium text-slate-700">
                      {opt.label}
                    </div>
                    {selected && (
                      <Check className="absolute right-1 top-1 h-3.5 w-3.5 rounded-full bg-blue-600 p-0.5 text-white" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700">
              Location Pin ({pin.zoneName})
            </label>
            <div className="mt-1.5">
              <InteractiveMap
                zones={zones}
                selectable
                selectedPin={pin}
                onSelectLocation={(coords) => setPin(coords)}
                heightClass="h-56"
              />
            </div>
            <input
              type="text"
              value={venueDetail}
              onChange={(e) => setVenueDetail(e.target.value)}
              placeholder="Specific spot (e.g. 2nd floor desk, Gate B bench)"
              className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" />
            {submitting
              ? 'AI Agent Analyzing & Scanning...'
              : `Submit ${type === 'lost' ? 'Lost' : 'Found'} Report & Run AI Match`}
          </button>
        </div>
      </form>
    </div>
  );
};
