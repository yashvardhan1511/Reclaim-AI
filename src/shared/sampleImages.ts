function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg.trim())}`;
}

export const SAMPLE_IMAGES = {
  headphones: svgToDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#e2e8f0"/>
          <stop offset="100%" stop-color="#cbd5e1"/>
        </linearGradient>
      </defs>
      <rect width="400" height="300" fill="url(#bg)"/>
      <ellipse cx="200" cy="248" rx="115" ry="18" fill="#94a3b8" opacity="0.35"/>
      <path d="M115 155 C115 68, 285 68, 285 155" fill="none" stroke="#1e293b" stroke-width="18" stroke-linecap="round"/>
      <path d="M122 155 C122 76, 278 76, 278 155" fill="none" stroke="#334155" stroke-width="6" stroke-linecap="round"/>
      <rect x="92" y="140" width="38" height="72" rx="18" fill="#0f172a"/>
      <rect x="122" y="148" width="14" height="56" rx="7" fill="#334155"/>
      <rect x="270" y="140" width="38" height="72" rx="18" fill="#0f172a"/>
      <rect x="264" y="148" width="14" height="56" rx="7" fill="#334155"/>
      <circle cx="108" cy="176" r="5" fill="#94a3b8"/>
      <circle cx="292" cy="176" r="5" fill="#94a3b8"/>
      <rect x="165" y="64" width="70" height="10" rx="5" fill="#475569"/>
      <circle cx="288" cy="154" r="4" fill="#ef4444"/>
      <text x="200" y="280" font-family="sans-serif" font-size="12" fill="#475569" text-anchor="middle">Matte Black Wireless Over-Ear Headphones</text>
    </svg>
  `),
  wallet: svgToDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">
      <rect width="400" height="300" fill="#f1f5f9"/>
      <ellipse cx="200" cy="240" rx="125" ry="18" fill="#94a3b8" opacity="0.35"/>
      <rect x="92" y="88" width="216" height="136" rx="16" fill="#7c2d12"/>
      <rect x="102" y="98" width="196" height="116" rx="10" fill="none" stroke="#b45309" stroke-width="2" stroke-dasharray="6 4"/>
      <rect x="92" y="142" width="216" height="24" fill="#5c1f0c" opacity="0.5"/>
      <rect x="230" y="132" width="84" height="44" rx="8" fill="#9a3412" stroke="#b45309" stroke-width="2"/>
      <circle cx="250" cy="154" r="6" fill="#fbbf24"/>
      <rect x="122" y="106" width="48" height="22" rx="4" fill="#e2e8f0" opacity="0.85"/>
      <text x="200" y="274" font-family="sans-serif" font-size="12" fill="#64748b" text-anchor="middle">Cognac Leather Bifold Wallet</text>
    </svg>
  `),
  laptop: svgToDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">
      <rect width="400" height="300" fill="#e2e8f0"/>
      <ellipse cx="200" cy="245" rx="145" ry="16" fill="#94a3b8" opacity="0.35"/>
      <rect x="85" y="65" width="230" height="155" rx="12" fill="#94a3b8" stroke="#64748b" stroke-width="3"/>
      <rect x="95" y="75" width="210" height="135" rx="6" fill="#cbd5e1"/>
      <circle cx="145" cy="120" r="18" fill="#2563eb"/>
      <polygon points="145,108 156,128 134,128" fill="#93c5fd"/>
      <rect x="225" y="150" width="48" height="28" rx="6" fill="#10b981"/>
      <circle cx="252" cy="112" r="14" fill="#f59e0b"/>
      <path d="M62 224 L338 224 L350 236 L50 236 Z" fill="#64748b"/>
      <text x="200" y="275" font-family="sans-serif" font-size="12" fill="#475569" text-anchor="middle">Space Silver 14-inch Laptop with Stickers</text>
    </svg>
  `),
  keys: svgToDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">
      <rect width="400" height="300" fill="#f8fafc"/>
      <circle cx="185" cy="105" r="32" fill="none" stroke="#64748b" stroke-width="8"/>
      <rect x="118" y="132" width="56" height="92" rx="14" fill="#0f172a"/>
      <circle cx="146" cy="158" r="8" fill="#334155"/>
      <rect x="136" y="176" width="20" height="10" rx="3" fill="#475569"/>
      <rect x="195" y="135" width="14" height="82" rx="4" fill="#eab308" transform="rotate(-14 195 135)"/>
      <rect x="218" y="128" width="12" height="72" rx="4" fill="#94a3b8" transform="rotate(18 218 128)"/>
      <circle cx="242" cy="102" r="18" fill="#3b82f6"/>
      <text x="200" y="275" font-family="sans-serif" font-size="12" fill="#64748b" text-anchor="middle">Keyring with Car Fob &amp; Blue Tag</text>
    </svg>
  `),
  backpack: svgToDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">
      <rect width="400" height="300" fill="#f1f5f9"/>
      <ellipse cx="200" cy="252" rx="100" ry="15" fill="#94a3b8" opacity="0.35"/>
      <path d="M168 58 C168 40, 232 40, 232 58" fill="none" stroke="#1e3a8a" stroke-width="10"/>
      <rect x="122" y="62" width="156" height="184" rx="28" fill="#1e3a8a"/>
      <rect x="136" y="138" width="128" height="92" rx="16" fill="#1d4ed8"/>
      <rect x="150" y="152" width="100" height="6" rx="3" fill="#93c5fd"/>
      <circle cx="260" cy="122" r="12" fill="none" stroke="#f97316" stroke-width="5"/>
      <rect x="156" y="92" width="88" height="16" rx="6" fill="#172554"/>
      <text x="200" y="280" font-family="sans-serif" font-size="12" fill="#475569" text-anchor="middle">Navy Canvas Commuter Backpack</text>
    </svg>
  `),
  glasses: svgToDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">
      <rect width="400" height="300" fill="#f8fafc"/>
      <ellipse cx="200" cy="230" rx="130" ry="16" fill="#cbd5e1" opacity="0.5"/>
      <rect x="82" y="110" width="96" height="68" rx="20" fill="#78350f" opacity="0.88" stroke="#451a03" stroke-width="7"/>
      <rect x="222" y="110" width="96" height="68" rx="20" fill="#78350f" opacity="0.88" stroke="#451a03" stroke-width="7"/>
      <path d="M178 134 Q200 124 222 134" fill="none" stroke="#451a03" stroke-width="7"/>
      <line x1="65" y1="128" x2="82" y2="128" stroke="#451a03" stroke-width="6"/>
      <line x1="318" y1="128" x2="335" y2="128" stroke="#451a03" stroke-width="6"/>
      <text x="200" y="272" font-family="sans-serif" font-size="12" fill="#64748b" text-anchor="middle">Tortoiseshell Sunglasses</text>
    </svg>
  `),
};

export const SAMPLE_IMAGE_OPTIONS = [
  { id: 'headphones', label: 'Black Over-Ear Headphones', url: SAMPLE_IMAGES.headphones },
  { id: 'wallet', label: 'Brown Leather Wallet', url: SAMPLE_IMAGES.wallet },
  { id: 'laptop', label: 'Silver Laptop + Stickers', url: SAMPLE_IMAGES.laptop },
  { id: 'keys', label: 'Car Fob & Keyring', url: SAMPLE_IMAGES.keys },
  { id: 'backpack', label: 'Navy Commuter Backpack', url: SAMPLE_IMAGES.backpack },
  { id: 'glasses', label: 'Tortoiseshell Sunglasses', url: SAMPLE_IMAGES.glasses },
];
