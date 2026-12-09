import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { PassThrough } from 'node:stream';
import type { Socket } from 'node:net';
import { dbRepo, resetDbForTests } from '../src/server/db/database.js';
import { createApp } from '../src/server/app.js';
import { ensureSeeded } from '../src/server/db/seed.js';
import {
  addRecoveryMessage,
  confirmHandover,
  ingestAndProcessItem,
  redactMatchForViewer,
  selectRecoverySlot,
  submitVerificationAnswers,
} from '../src/server/ai/agentWorkflow.js';
import { SAMPLE_IMAGES } from '../src/shared/sampleImages.js';
import { MAP_ZONES } from '../src/shared/locations.js';

function setupUsers() {
  resetDbForTests();
  dbRepo.upsertUser({
    id: 'user_owner',
    name: 'Alex Owner',
    email: 'owner@test.local',
    phone: '555-0101',
    role: 'member',
    avatarColor: '#2563eb',
    trustScore: 95,
    defaultZone: 'Main Innovation Library',
  });
  dbRepo.upsertUser({
    id: 'user_finder',
    name: 'Maya Finder',
    email: 'finder@test.local',
    phone: '555-0102',
    role: 'member',
    avatarColor: '#059669',
    trustScore: 97,
    defaultZone: 'Main Innovation Library',
  });
}

test('Autonomous matching scores high for multimodal match and low for mismatch', async () => {
  setupUsers();
  const lib = MAP_ZONES[1];
  const now = Date.now();

  await ingestAndProcessItem({
    type: 'lost',
    reporterId: 'user_owner',
    reporterName: 'Alex Owner',
    title: 'Sony WH-1000XM5 Wireless Headphones',
    description: 'Matte black wireless over-ear headphones left at library study desk.',
    category: 'electronics',
    brand: 'Sony',
    color: 'Black',
    distinctiveMarks: 'Red scuff on right earcup',
    imageDataUrl: SAMPLE_IMAGES.headphones,
    location: { lat: lib.lat, lng: lib.lng, zoneName: lib.name, venueDetail: '2nd floor' },
    occurredAt: new Date(now - 4 * 3600000).toISOString(),
  });

  // Unrelated item should NOT match
  const walletResult = await ingestAndProcessItem({
    type: 'found',
    reporterId: 'user_finder',
    reporterName: 'Maya Finder',
    title: 'Brown Leather Wallet',
    description: 'Found a cognac leather bifold wallet.',
    category: 'accessories',
    brand: 'Bellroy',
    color: 'Brown',
    distinctiveMarks: 'Initials M.K.',
    imageDataUrl: SAMPLE_IMAGES.wallet,
    location: { lat: MAP_ZONES[7].lat, lng: MAP_ZONES[7].lng, zoneName: MAP_ZONES[7].name, venueDetail: 'Bus bay' },
    occurredAt: new Date(now - 2 * 3600000).toISOString(),
  });
  assert.equal(walletResult.newMatches.length, 0);

  // Matching item SHOULD match autonomously
  const hpResult = await ingestAndProcessItem({
    type: 'found',
    reporterId: 'user_finder',
    reporterName: 'Maya Finder',
    title: 'Black Over-Ear Headphones',
    description: 'Matte black Sony wireless headphones found at library desk.',
    category: 'electronics',
    brand: 'Sony',
    color: 'Matte Black',
    distinctiveMarks: 'Small red scuff on right earcup and USB-C adapter in case',
    hiddenTraits: [
      {
        id: 'ht_1',
        category: 'markings',
        questionHint: 'Any scuff on earcup?',
        secretFact: 'Small red scuff on right earcup',
      },
      {
        id: 'ht_2',
        category: 'contents',
        questionHint: 'What adapter is inside the case?',
        secretFact: 'USB-C adapter inside case',
      },
    ],
    imageDataUrl: SAMPLE_IMAGES.headphones,
    location: { lat: lib.lat + 0.0001, lng: lib.lng, zoneName: lib.name, venueDetail: '2nd floor window' },
    occurredAt: new Date(now - 2 * 3600000).toISOString(),
  });

  assert.equal(hpResult.newMatches.length, 1);
  const match = hpResult.newMatches[0];
  assert.ok(match.scores.overall >= 75, `Expected >=75, got ${match.scores.overall}`);
  assert.ok(match.questions.length >= 2);

  // Privacy check: redacted view for owner hides expectedAnswer & hiddenTraits
  const redactedForOwner = redactMatchForViewer(match, 'user_owner');
  assert.equal(redactedForOwner.foundItem?.hiddenTraits, undefined);
  assert.equal(redactedForOwner.questions[0].expectedAnswer, undefined);

  // Notifications sent to both owner and finder
  assert.ok(dbRepo.listNotifications('user_owner').length >= 1);
  assert.ok(dbRepo.listNotifications('user_finder').length >= 1);
});

test('Agentic verification, safe hub recovery coordination, and PIN handover', async () => {
  setupUsers();
  const lib = MAP_ZONES[1];
  const now = Date.now();

  await ingestAndProcessItem({
    type: 'lost',
    reporterId: 'user_owner',
    reporterName: 'Alex Owner',
    title: 'Silver MacBook Pro 14"',
    description: 'Silver laptop with rocket and leaf stickers.',
    category: 'electronics',
    brand: 'Apple',
    color: 'Silver',
    distinctiveMarks: 'Blue rocket sticker and green leaf sticker',
    imageDataUrl: SAMPLE_IMAGES.laptop,
    location: { lat: lib.lat, lng: lib.lng, zoneName: lib.name, venueDetail: 'Study table' },
    occurredAt: new Date(now - 3 * 3600000).toISOString(),
  });

  const found = await ingestAndProcessItem({
    type: 'found',
    reporterId: 'user_finder',
    reporterName: 'Maya Finder',
    title: 'Silver 14-inch Laptop with Stickers',
    description: 'Found silver Apple laptop at library table.',
    category: 'electronics',
    brand: 'Apple',
    color: 'Silver',
    distinctiveMarks: 'Blue rocket sticker and green leaf sticker on lid',
    hiddenTraits: [
      {
        id: 'ht_mac_1',
        category: 'markings',
        questionHint: 'Describe the stickers on the lid.',
        secretFact: 'Blue rocket sticker and green leaf sticker',
      },
    ],
    imageDataUrl: SAMPLE_IMAGES.laptop,
    location: { lat: lib.lat, lng: lib.lng, zoneName: lib.name, venueDetail: 'Study table' },
    occurredAt: new Date(now - 1 * 3600000).toISOString(),
  });

  const match = found.newMatches[0];
  assert.ok(match);

  // Submit passing verification answers
  const verified = await submitVerificationAnswers(
    match.id,
    match.questions.map((q, idx) => ({
      questionId: q.id,
      answer:
        idx === 0
          ? 'It has a blue rocket sticker and a green leaf sticker on the lid'
          : 'Main Innovation Library study table',
    }))
  );

  assert.equal(verified.status, 'recovery_in_progress');
  assert.ok(verified.recoveryPlan);
  assert.equal(verified.recoveryPlan.handoverPin.length, 6);

  // Select meetup slot & send message triggering agent chime-in
  const scheduled = selectRecoverySlot(match.id, verified.recoveryPlan.proposedSlots[0]);
  assert.equal(scheduled.recoveryPlan?.selectedSlot, verified.recoveryPlan.proposedSlots[0]);

  const chatted = addRecoveryMessage(
    match.id,
    'user_owner',
    'Alex Owner',
    'owner',
    'I have arrived at the front desk now!'
  );
  assert.ok((chatted.recoveryPlan?.messages.length ?? 0) >= 3);

  // Wrong PIN fails
  assert.throws(() => confirmHandover(match.id, '000000'), /Invalid Handover PIN/);

  // Correct PIN completes handover
  const completed = confirmHandover(match.id, verified.recoveryPlan.handoverPin);
  assert.equal(completed.status, 'recovered');
  assert.equal(dbRepo.getItem(match.lostItemId)?.status, 'recovered');
  assert.equal(dbRepo.getItem(match.foundItemId)?.status, 'recovered');
});

test('Failed verification protects found item and marks match rejected', async () => {
  setupUsers();
  const cafe = MAP_ZONES[3];
  const now = Date.now();

  await ingestAndProcessItem({
    type: 'lost',
    reporterId: 'user_owner',
    reporterName: 'Alex Owner',
    title: 'Tortoiseshell Sunglasses',
    description: 'Brown tortoiseshell sunglasses left at coffee shop.',
    category: 'accessories',
    brand: 'Ray-Ban',
    color: 'Brown',
    distinctiveMarks: 'Scratch on left temple',
    imageDataUrl: SAMPLE_IMAGES.glasses,
    location: { lat: cafe.lat, lng: cafe.lng, zoneName: cafe.name, venueDetail: 'Counter' },
    occurredAt: new Date(now - 4 * 3600000).toISOString(),
  });

  const found = await ingestAndProcessItem({
    type: 'found',
    reporterId: 'user_finder',
    reporterName: 'Maya Finder',
    title: 'Brown Tortoiseshell Sunglasses',
    description: 'Found brown sunglasses at Artisan Roast Coffee Hub.',
    category: 'accessories',
    brand: 'Ray-Ban',
    color: 'Brown',
    distinctiveMarks: 'Gold initials R.K. engraved inside right temple arm',
    hiddenTraits: [
      {
        id: 'ht_sg_1',
        category: 'identifier',
        questionHint: 'What initials are engraved inside the arm?',
        secretFact: 'Gold initials R.K.',
      },
    ],
    imageDataUrl: SAMPLE_IMAGES.glasses,
    location: { lat: cafe.lat, lng: cafe.lng, zoneName: cafe.name, venueDetail: 'Window bar' },
    occurredAt: new Date(now - 2 * 3600000).toISOString(),
  });

  const match = found.newMatches[0];
  assert.ok(match);

  const rejected = await submitVerificationAnswers(
    match.id,
    match.questions.map((q) => ({
      questionId: q.id,
      answer: 'Not sure, maybe plain black plastic with no marks at the subway',
    }))
  );

  assert.equal(rejected.status, 'rejected');
  assert.equal(dbRepo.getItem(match.foundItemId)?.status, 'open');
});

async function dispatchExpress(
  app: ReturnType<typeof createApp>,
  method: string,
  url: string,
  body?: unknown
): Promise<{ status: number; json: unknown }> {
  const socket = new PassThrough() as unknown as Socket;
  const req = new http.IncomingMessage(socket);
  req.method = method;
  req.url = url;
  const payload = body !== undefined ? JSON.stringify(body) : '';
  req.headers = {
    'content-type': 'application/json',
    'content-length': String(Buffer.byteLength(payload)),
  };

  const res = new http.ServerResponse(req);
  const chunks: Buffer[] = [];
  const origWrite = res.write.bind(res);
  const origEnd = res.end.bind(res);

  res.write = ((chunk: unknown, ...rest: unknown[]) => {
    if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
    return (origWrite as (...args: unknown[]) => boolean)(chunk, ...rest);
  }) as typeof res.write;

  const done = new Promise<{ status: number; json: unknown }>((resolve) => {
    res.end = ((chunk?: unknown, ...rest: unknown[]) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      const text = Buffer.concat(chunks).toString('utf8');
      resolve({
        status: res.statusCode,
        json: text ? JSON.parse(text) : null,
      });
      return (origEnd as (...args: unknown[]) => http.ServerResponse)(chunk, ...rest);
    }) as typeof res.end;
  });

  app(req, res);
  if (payload) req.push(payload);
  req.push(null);
  return done;
}

test('Express REST API serves seeded data and processes live item match', async () => {
  resetDbForTests();
  await ensureSeeded();

  const app = createApp();

  const healthRes = await dispatchExpress(app, 'GET', '/api/health');
  assert.equal(healthRes.status, 200);
  assert.equal((healthRes.json as { ok: boolean }).ok, true);

  const bootRes = await dispatchExpress(app, 'GET', '/api/bootstrap?viewerId=user_alex');
  assert.equal(bootRes.status, 200);
  const boot = bootRes.json as {
    items: unknown[];
    matches: unknown[];
    notifications: unknown[];
  };
  assert.ok(boot.items.length >= 6);
  assert.ok(boot.matches.length >= 2);
  assert.ok(boot.notifications.length >= 1);

  // Submit a Found MacBook matching seeded Lost MacBook
  const cafe = MAP_ZONES[3];
  const postRes = await dispatchExpress(app, 'POST', '/api/items', {
    type: 'found',
    reporterId: 'user_maya',
    title: 'Silver 14-inch Laptop with Rocket & Leaf Stickers',
    description: 'Found silver MacBook Pro on outdoor patio bench at Artisan Roast Coffee Hub.',
    category: 'electronics',
    brand: 'Apple',
    color: 'Silver',
    distinctiveMarks: 'Blue triangle rocket sticker and green leaf badge',
    imageDataUrl: SAMPLE_IMAGES.laptop,
    location: { lat: cafe.lat, lng: cafe.lng, zoneName: cafe.name, venueDetail: 'Patio bench' },
    occurredAt: new Date().toISOString(),
  });
  assert.equal(postRes.status, 201);
  const created = postRes.json as { newMatches: Array<{ scores: { overall: number } }> };
  assert.ok(created.newMatches.length >= 1);
  assert.ok(created.newMatches[0].scores.overall >= 70);
});
