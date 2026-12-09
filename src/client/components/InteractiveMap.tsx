import React from 'react';
import { ShieldCheck, MapPin } from 'lucide-react';
import type { ItemMatch, ItemReport, MapZone } from '../../shared/types.js';
import { coordsToSvg, svgToCoords } from '../../shared/locations.js';

interface InteractiveMapProps {
  zones: MapZone[];
  items?: ItemReport[];
  matches?: ItemMatch[];
  selectable?: boolean;
  selectedPin?: { lat: number; lng: number; zoneName: string } | null;
  onSelectLocation?: (coords: { lat: number; lng: number; zoneName: string }) => void;
  onSelectItem?: (item: ItemReport) => void;
  highlightedMatchId?: string | null;
  heightClass?: string;
}

export const InteractiveMap: React.FC<InteractiveMapProps> = ({
  zones,
  items = [],
  matches = [],
  selectable = false,
  selectedPin = null,
  onSelectLocation,
  onSelectItem,
  highlightedMatchId = null,
  heightClass = 'h-80',
}) => {
  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!selectable || !onSelectLocation) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    const { lat, lng } = svgToCoords(x, y);

    // Find closest zone name
    let nearest = zones[0];
    let minD = Infinity;
    for (const z of zones) {
      const d = Math.hypot(z.x - x, z.y - y);
      if (d < minD) {
        minD = d;
        nearest = z;
      }
    }
    onSelectLocation({ lat, lng, zoneName: nearest?.name ?? 'Metro District' });
  };

  const itemById = new Map(items.map((i) => [i.id, i]));

  return (
    <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        onClick={handleSvgClick}
        className={`w-full ${heightClass} ${selectable ? 'cursor-crosshair' : ''} select-none`}
      >
        {/* Map Canvas Background */}
        <rect x="0" y="0" width="100" height="100" fill="#f1f5f9" />

        {/* Subtle Park & Plaza Blocks */}
        <rect x="50" y="64" width="24" height="22" rx="4" fill="#dcfce7" opacity="0.8" />
        <rect x="44" y="37" width="18" height="15" rx="3" fill="#e2e8f0" opacity="0.7" />
        <rect x="72" y="16" width="16" height="16" rx="3" fill="#e0e7ff" opacity="0.6" />

        {/* Street Grid */}
        {[20, 40, 60, 80].map((v) => (
          <React.Fragment key={v}>
            <line x1="0" y1={v} x2="100" y2={v} stroke="#e2e8f0" strokeWidth="0.6" />
            <line x1={v} y1="0" x2={v} y2="100" stroke="#e2e8f0" strokeWidth="0.6" />
          </React.Fragment>
        ))}

        {/* Metro Transit Line */}
        <path
          d="M 8 82 Q 24 52, 22 34 T 54 44 T 86 20"
          fill="none"
          stroke="#93c5fd"
          strokeWidth="1.2"
          strokeDasharray="2 1.5"
        />

        {/* Match Arcs */}
        {matches.map((m) => {
          const lost = itemById.get(m.lostItemId);
          const found = itemById.get(m.foundItemId);
          if (!lost || !found) return null;
          const p1 = coordsToSvg(lost.location.lat, lost.location.lng);
          const p2 = coordsToSvg(found.location.lat, found.location.lng);
          const isHighlighted = highlightedMatchId === m.id;
          return (
            <line
              key={m.id}
              x1={p1.x}
              y1={p1.y}
              x2={p2.x}
              y2={p2.y}
              stroke={isHighlighted ? '#2563eb' : '#64748b'}
              strokeWidth={isHighlighted ? '1.1' : '0.6'}
              strokeDasharray="1.8 1.2"
              opacity={isHighlighted ? 0.95 : 0.45}
            />
          );
        })}

        {/* District Zone Landmarks */}
        {zones.map((z) => (
          <g
            key={z.id}
            onClick={(e) => {
              if (!selectable || !onSelectLocation) return;
              e.stopPropagation();
              onSelectLocation({ lat: z.lat, lng: z.lng, zoneName: z.name });
            }}
            className={selectable ? 'cursor-pointer' : ''}
          >
            <circle
              cx={z.x}
              cy={z.y}
              r={z.isSafeHub ? 2.5 : 1.7}
              fill={z.isSafeHub ? '#dbeafe' : '#ffffff'}
              stroke={z.isSafeHub ? '#2563eb' : '#94a3b8'}
              strokeWidth="0.7"
            />
            <text
              x={z.x}
              y={z.y + 4.8}
              textAnchor="middle"
              fontSize="2.6"
              fontWeight="600"
              fill="#334155"
            >
              {z.shortName}
            </text>
          </g>
        ))}

        {/* Item Report Pins */}
        {items.map((item) => {
          const pt = coordsToSvg(item.location.lat, item.location.lng);
          const isLost = item.type === 'lost';
          const fill =
            item.status === 'recovered'
              ? '#64748b'
              : isLost
              ? '#e11d48'
              : '#059669';
          return (
            <g
              key={item.id}
              onClick={(e) => {
                if (!onSelectItem) return;
                e.stopPropagation();
                onSelectItem(item);
              }}
              className={onSelectItem ? 'cursor-pointer' : ''}
            >
              <circle
                cx={pt.x}
                cy={pt.y}
                r="2.4"
                fill={fill}
                stroke="#ffffff"
                strokeWidth="0.7"
              />
              <title>{`${item.type.toUpperCase()}: ${item.title} (${item.location.zoneName})`}</title>
            </g>
          );
        })}

        {/* User Selected Pin */}
        {selectedPin && (() => {
          const pt = coordsToSvg(selectedPin.lat, selectedPin.lng);
          return (
            <g>
              <circle cx={pt.x} cy={pt.y} r="4.5" fill="#2563eb" opacity="0.2" />
              <circle cx={pt.x} cy={pt.y} r="2.5" fill="#2563eb" stroke="#ffffff" strokeWidth="0.8" />
            </g>
          );
        })()}
      </svg>

      {/* Map Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white/95 px-3 py-2 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-600" /> Lost Item
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" /> Found Item
          </span>
          <span className="inline-flex items-center gap-1 text-blue-700">
            <ShieldCheck className="h-3.5 w-3.5" /> Safe Exchange Hub
          </span>
        </div>
        {selectable && (
          <span className="inline-flex items-center gap-1 font-medium text-blue-700">
            <MapPin className="h-3.5 w-3.5" />
            {selectedPin ? `Pinned: ${selectedPin.zoneName}` : 'Click map or zone to drop pin'}
          </span>
        )}
      </div>
    </div>
  );
};
