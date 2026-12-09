import { dbRepo } from './database.js';
import { SAMPLE_IMAGES } from '../../shared/sampleImages.js';
import { MAP_ZONES } from '../../shared/locations.js';
import {
  ingestAndProcessItem,
  submitVerificationAnswers,
} from '../ai/agentWorkflow.js';
import type { UserPersona } from '../../shared/types.js';

export const SEED_USERS: UserPersona[] = [
  {
    id: 'user_alex',
    name: 'Alex Rivera',
    email: 'alex.rivera@metro.edu',
    phone: '+1 (415) 555-0142',
    role: 'member',
    avatarColor: '#2563eb',
    trustScore: 96,
    defaultZone: 'Main Innovation Library',
  },
  {
    id: 'user_maya',
    name: 'Maya Lin',
    email: 'maya.lin@metro.edu',
    phone: '+1 (415) 555-0189',
    role: 'member',
    avatarColor: '#059669',
    trustScore: 98,
    defaultZone: 'Central Metro Station',
  },
  {
    id: 'user_jordan',
    name: 'Jordan Vance',
    email: 'jordan.vance@metro.edu',
    phone: '+1 (415) 555-0174',
    role: 'member',
    avatarColor: '#d97706',
    trustScore: 94,
    defaultZone: 'Artisan Roast Coffee Hub',
  },
  {
    id: 'user_steward',
    name: 'Samira Chen (Hub Steward)',
    email: 'steward@reclaim-hub.org',
    phone: '+1 (415) 555-0100',
    role: 'steward',
    avatarColor: '#7c3aed',
    trustScore: 100,
    defaultZone: 'Civic Commons Plaza',
  },
];

function zone(id: string) {
  return MAP_ZONES.find((z) => z.id === id) ?? MAP_ZONES[0];
}

export async function ensureSeeded(): Promise<void> {
  if (dbRepo.listUsers().length > 0) return;

  for (const u of SEED_USERS) {
    dbRepo.upsertUser(u);
  }

  const now = Date.now();
  const hoursAgo = (h: number) => new Date(now - h * 3600000).toISOString();

  const lib = zone('north-library');
  const metro = zone('central-station');
  const cafe = zone('roastery-cafe');
  const turing = zone('engineering-hall');
  const union = zone('student-union');

  // 1. Lost Sony Headphones (Alex) + Found Matte Black Headphones (Maya) -> auto-matched, ready for Alex to verify!
  await ingestAndProcessItem({
    type: 'lost',
    reporterId: 'user_alex',
    reporterName: 'Alex Rivera',
    title: 'Sony WH-1000XM5 Wireless Headphones',
    description:
      'Matte black over-ear noise cancelling headphones in a charcoal fabric case. Left on a 2nd floor quiet study table near the north windows.',
    category: 'electronics',
    brand: 'Sony',
    color: 'Matte Black',
    distinctiveMarks: 'Small red scuff on the right earcup hinge and a silver USB-C dongle inside the case mesh',
    imageDataUrl: SAMPLE_IMAGES.headphones,
    location: {
      lat: lib.lat + 0.0002,
      lng: lib.lng - 0.0001,
      zoneName: lib.name,
      venueDetail: '2nd floor quiet study pod table',
    },
    occurredAt: hoursAgo(8),
  });

  await ingestAndProcessItem({
    type: 'found',
    reporterId: 'user_maya',
    reporterName: 'Maya Lin',
    title: 'Black Over-Ear ANC Headphones in Case',
    description:
      'Found matte black wireless over-ear headphones inside a dark cloth zip case left behind on a library study desk.',
    category: 'electronics',
    brand: 'Sony',
    color: 'Black',
    distinctiveMarks: 'Tiny red paint nick on the right earcup and a silver USB-C adapter tucked in the inner pocket',
    hiddenTraits: [
      {
        id: 'ht_hp_1',
        category: 'markings',
        questionHint: 'Is there any specific scuff, sticker, or paint mark on either earcup?',
        secretFact: 'Small red scuff/paint mark on the right earcup hinge',
      },
      {
        id: 'ht_hp_2',
        category: 'contents',
        questionHint: 'What small accessory was stored inside the headphone carrying case mesh pocket?',
        secretFact: 'Silver USB-C adapter / dongle inside the inner mesh pocket',
      },
    ],
    imageDataUrl: SAMPLE_IMAGES.headphones,
    location: {
      lat: lib.lat + 0.0001,
      lng: lib.lng + 0.0002,
      zoneName: lib.name,
      venueDetail: '2nd floor study desk near north window',
    },
    occurredAt: hoursAgo(6),
  });

  // 2. Lost Cognac Wallet (Jordan) + Found Brown Leather Wallet (Maya) -> auto-matched AND pre-verified into Recovery stage!
  await ingestAndProcessItem({
    type: 'lost',
    reporterId: 'user_jordan',
    reporterName: 'Jordan Vance',
    title: 'Cognac Leather Bifold Wallet',
    description:
      'Brown leather bifold wallet with brass snap tab. Dropped near the northbound escalator ticket gates.',
    category: 'accessories',
    brand: 'Bellroy',
    color: 'Brown',
    distinctiveMarks: 'Embossed initials J.V. inside and a brass snap clasp on the side',
    imageDataUrl: SAMPLE_IMAGES.wallet,
    location: {
      lat: metro.lat,
      lng: metro.lng,
      zoneName: metro.name,
      venueDetail: 'Northbound Clipper ticket gates',
    },
    occurredAt: hoursAgo(14),
  });

  const walletFoundResult = await ingestAndProcessItem({
    type: 'found',
    reporterId: 'user_maya',
    reporterName: 'Maya Lin',
    title: 'Brown Leather Bifold Wallet with Brass Snap',
    description:
      'Picked up a cognac brown leather wallet by the metro ticket turnstiles. Turned in safely and ready for verified owner pickup.',
    category: 'accessories',
    brand: 'Bellroy',
    color: 'Cognac Brown',
    distinctiveMarks: 'Monogrammed initials J.V. inside the bill fold and a yellow transit card in front slot',
    hiddenTraits: [
      {
        id: 'ht_wal_1',
        category: 'identifier',
        questionHint: 'What initials or monogram are stamped inside the leather fold?',
        secretFact: 'Initials J.V. embossed inside',
      },
      {
        id: 'ht_wal_2',
        category: 'contents',
        questionHint: 'What color transit or ID card sits in the outermost card slot?',
        secretFact: 'Yellow transit card in the front slot',
      },
    ],
    imageDataUrl: SAMPLE_IMAGES.wallet,
    location: {
      lat: metro.lat + 0.0003,
      lng: metro.lng + 0.0002,
      zoneName: metro.name,
      venueDetail: 'Northbound turnstiles near escalator',
    },
    occurredAt: hoursAgo(11),
  });

  if (walletFoundResult.newMatches.length > 0) {
    const m = walletFoundResult.newMatches[0];
    await submitVerificationAnswers(
      m.id,
      m.questions.map((q, idx) => ({
        questionId: q.id,
        answer:
          idx === 0
            ? 'The initials J.V. are embossed inside the fold'
            : idx === 1
            ? 'A yellow transit card is in the front slot'
            : 'Northbound ticket gates at Central Metro Station',
      }))
    );
  }

  // 3. Open Lost MacBook (Alex) — great for live Found item test!
  await ingestAndProcessItem({
    type: 'lost',
    reporterId: 'user_alex',
    reporterName: 'Alex Rivera',
    title: 'Space Silver MacBook Pro 14" with Stickers',
    description:
      'Silver 14-inch Apple MacBook Pro left on the patio bench at Artisan Roast Coffee Hub. Lid has a blue triangle rocket sticker, green leaf badge, and orange circle decal.',
    category: 'electronics',
    brand: 'Apple',
    color: 'Silver',
    distinctiveMarks: 'Blue triangle rocket sticker, green rectangular sticker, and orange dot on top lid',
    imageDataUrl: SAMPLE_IMAGES.laptop,
    location: {
      lat: cafe.lat,
      lng: cafe.lng,
      zoneName: cafe.name,
      venueDetail: 'Outdoor wooden patio bench by Market Walk',
    },
    occurredAt: hoursAgo(4),
  });

  // 4. Open Found Car Keys (Steward)
  await ingestAndProcessItem({
    type: 'found',
    reporterId: 'user_steward',
    reporterName: 'Samira Chen (Hub Steward)',
    title: 'Keyring with Black Car Fob & Blue Tag',
    description:
      'Found a titanium keyring holding a black keyless entry fob, one brass house key, and a round blue plastic tag outside Turing Hall.',
    category: 'keys',
    brand: 'Toyota',
    color: 'Black & Brass',
    distinctiveMarks: 'Round blue tag labeled LAB-4B and two tiny notches on the brass key',
    hiddenTraits: [
      {
        id: 'ht_key_1',
        category: 'identifier',
        questionHint: 'What text or room code is written on the round blue plastic tag?',
        secretFact: 'LAB-4B',
      },
      {
        id: 'ht_key_2',
        category: 'markings',
        questionHint: 'How many keys are attached alongside the car fob and what metal is the house key?',
        secretFact: 'One brass house key and one silver key alongside the black car fob',
      },
    ],
    imageDataUrl: SAMPLE_IMAGES.keys,
    location: {
      lat: turing.lat,
      lng: turing.lng,
      zoneName: turing.name,
      venueDetail: 'East entrance bike rack',
    },
    occurredAt: hoursAgo(3),
  });

  // 5. Open Lost Navy Backpack (Jordan)
  await ingestAndProcessItem({
    type: 'lost',
    reporterId: 'user_jordan',
    reporterName: 'Jordan Vance',
    title: 'Navy Canvas Commuter Backpack',
    description:
      'Dark navy canvas backpack with an orange aluminum carabiner clipped to the right side strap. Left under a booth at Metro Union Food Court.',
    category: 'bags',
    brand: 'Herschel',
    color: 'Navy',
    distinctiveMarks: 'Orange climbing carabiner on side loop and silver reflective strip on front pocket',
    imageDataUrl: SAMPLE_IMAGES.backpack,
    location: {
      lat: union.lat,
      lng: union.lng,
      zoneName: union.name,
      venueDetail: 'Corner booth near Ramen counter',
    },
    occurredAt: hoursAgo(5),
  });
}
