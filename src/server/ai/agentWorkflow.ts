import crypto from 'node:crypto';
import type {
  AgentStepType,
  HiddenTrait,
  ItemMatch,
  ItemReport,
  QuestionEvaluation,
  RecoveryPlan,
  VerificationQuestion,
} from '../../shared/types.js';
import { findNearestSafeHub, MAP_ZONES } from '../../shared/locations.js';
import { dbRepo } from '../db/database.js';
import { verifyAnswerWithGemini } from './geminiClient.js';
import {
  analyzeItemVisuals,
  detectBrand,
  inferCategory,
  normalizeTokens,
  scoreItemPair,
} from './matchingEngine.js';

export const AUTO_MATCH_THRESHOLD = 64;
export const VERIFICATION_PASS_THRESHOLD = 72;

function newId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(5).toString('hex')}`;
}

function addTrace(
  workflowRunId: string,
  step: AgentStepType,
  status: 'info' | 'success' | 'warning' | 'action',
  summary: string,
  detail: string,
  relatedItemId?: string,
  relatedMatchId?: string
): void {
  dbRepo.insertTrace({
    id: newId('trc'),
    workflowRunId,
    step,
    status,
    summary,
    detail,
    relatedItemId,
    relatedMatchId,
    createdAt: new Date().toISOString(),
  });
}

function synthesizeHiddenTraits(
  title: string,
  description: string,
  distinctiveMarks: string,
  venueDetail: string,
  ocrText: string | null
): HiddenTrait[] {
  const traits: HiddenTrait[] = [];

  if (distinctiveMarks.trim().length > 0) {
    traits.push({
      id: newId('ht'),
      category: 'markings',
      questionHint: 'Describe any distinctive markings, stickers, scratches, or custom wear on the item.',
      secretFact: distinctiveMarks.trim(),
    });
  }

  if (ocrText && ocrText.trim().length > 0) {
    traits.push({
      id: newId('ht'),
      category: 'identifier',
      questionHint: 'Is there any visible text, label, engraving, or tag printed on the item?',
      secretFact: ocrText.trim(),
    });
  }

  if (venueDetail.trim().length > 0) {
    traits.push({
      id: newId('ht'),
      category: 'accessory',
      questionHint: 'Where exactly inside the area was the item likely left (e.g. specific counter, seat, or shelf)?',
      secretFact: venueDetail.trim(),
    });
  }

  if (traits.length === 0) {
    traits.push({
      id: newId('ht'),
      category: 'markings',
      questionHint: 'What specific detail about the condition, accessories, or contents confirms this item is yours?',
      secretFact: `${title} — ${description}`.slice(0, 140),
    });
  }

  return traits;
}

export function generateVerificationQuestions(
  lostItem: ItemReport,
  foundItem: ItemReport
): VerificationQuestion[] {
  const questions: VerificationQuestion[] = [];
  const traits = foundItem.hiddenTraits ?? [];

  for (const trait of traits.slice(0, 2)) {
    const rubric = normalizeTokens(trait.secretFact).slice(0, 8);
    questions.push({
      id: newId('vq'),
      question: trait.questionHint,
      expectedAnswer: trait.secretFact,
      rubricKeywords: rubric,
      difficulty: trait.category === 'identifier' || trait.category === 'contents' ? 'high' : 'medium',
    });
  }

  // Always add a contextual provenance or micro-detail question if under 3
  if (questions.length < 3) {
    const locationFact = `${foundItem.location.zoneName} ${foundItem.location.venueDetail}`;
    questions.push({
      id: newId('vq'),
      question: `Around ${foundItem.location.zoneName}, what specific spot or surrounding context best matches where you last had your ${lostItem.category}?`,
      expectedAnswer: locationFact,
      rubricKeywords: normalizeTokens(locationFact).slice(0, 6),
      difficulty: 'medium',
    });
  }

  return questions;
}

function evaluateAnswerLocally(
  expectedAnswer: string,
  rubricKeywords: string[],
  userAnswer: string
): QuestionEvaluation {
  const cleanUser = userAnswer.trim().toLowerCase();
  if (cleanUser.length < 2) {
    return {
      score: 0,
      verdict: 'fail',
      rationale: 'Response was empty or too brief to verify ownership.',
    };
  }

  const userTokens = new Set(normalizeTokens(cleanUser));
  const expectedTokens = Array.from(
    new Set([...normalizeTokens(expectedAnswer), ...rubricKeywords.map((k) => k.toLowerCase())])
  );

  // Also check literal substring / number matches (PINs, last-4, initials, sticker names)
  const expectedNumbers: string[] = expectedAnswer.match(/\d{2,}/g) ?? [];
  const userNumbers: string[] = cleanUser.match(/\d{2,}/g) ?? [];
  let numberBonus = 0;
  for (const num of expectedNumbers) {
    if (userNumbers.includes(num) || cleanUser.includes(num)) {
      numberBonus += 35;
    }
  }

  let hits = 0;
  const matchedTerms: string[] = [];
  for (const tok of expectedTokens) {
    if (userTokens.has(tok) || cleanUser.includes(tok)) {
      hits++;
      matchedTerms.push(tok);
    }
  }

  const coverage = expectedTokens.length > 0 ? hits / Math.min(expectedTokens.length, 5) : 0;
  const rawScore = Math.min(98, Math.round(coverage * 88 + numberBonus));

  if (rawScore >= 68) {
    return {
      score: rawScore,
      verdict: 'pass',
      rationale: `Claimant accurately identified ${matchedTerms.length} key confidential trait(s).`,
    };
  }
  if (rawScore >= 40) {
    return {
      score: rawScore,
      verdict: 'partial',
      rationale: 'Partially aligns with item details, but lacks specific distinguishing confirmation.',
    };
  }
  return {
    score: rawScore,
    verdict: 'fail',
    rationale: 'Response did not match the confidential characteristics observed on the found item.',
  };
}

function buildRecoveryPlan(lostItem: ItemReport, foundItem: ItemReport): RecoveryPlan {
  const midLat = (lostItem.location.lat + foundItem.location.lat) / 2;
  const midLng = (lostItem.location.lng + foundItem.location.lng) / 2;
  const hub = findNearestSafeHub(midLat, midLng);

  const now = new Date();
  const slot1 = new Date(now.getTime() + 3 * 3600000);
  const slot2 = new Date(now.getTime() + 6 * 3600000);
  const slot3 = new Date(now.getTime() + 24 * 3600000);

  const fmt = (d: Date) =>
    d.toLocaleString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });

  const pin = String(Math.floor(100000 + Math.random() * 900000));

  return {
    hubId: hub.id,
    hubName: hub.name,
    hubAddress: hub.hubAddress ?? 'Main Public Attendant Desk',
    hubLat: hub.lat,
    hubLng: hub.lng,
    proposedSlots: [fmt(slot1), fmt(slot2), fmt(slot3)],
    selectedSlot: null,
    handoverPin: pin,
    finderConfirmed: false,
    ownerConfirmed: false,
    messages: [
      {
        id: newId('msg'),
        senderId: 'agent_reclaim',
        senderName: 'Reclaim AI Recovery Agent',
        senderRole: 'agent',
        text: `Ownership verified! I've selected "${hub.name}" (${hub.hubAddress ?? 'Safe Exchange Hub'}) as the safest midpoint exchange hub. Please choose a pickup window below and share the 6-digit Handover PIN only at physical exchange.`,
        createdAt: new Date().toISOString(),
      },
    ],
  };
}

export interface CreateItemInput {
  type: 'lost' | 'found';
  reporterId: string;
  reporterName: string;
  title: string;
  description: string;
  category?: ItemReport['category'];
  brand?: string | null;
  color: string;
  distinctiveMarks: string;
  hiddenTraits?: HiddenTrait[];
  imageDataUrl: string;
  clientHistogram?: number[];
  location: ItemReport['location'];
  occurredAt: string;
}

export async function ingestAndProcessItem(input: CreateItemInput): Promise<{
  item: ItemReport;
  newMatches: ItemMatch[];
  workflowRunId: string;
}> {
  const workflowRunId = newId('run');
  const now = new Date().toISOString();
  const itemId = newId(input.type === 'lost' ? 'lost' : 'found');

  addTrace(
    workflowRunId,
    'INGEST',
    'info',
    `Ingested new ${input.type.toUpperCase()} report: "${input.title}"`,
    `Reported by ${input.reporterName} at ${input.location.zoneName} (${input.location.venueDetail || 'pinned coordinates'}).`,
    itemId
  );

  const imageFeatures = await analyzeItemVisuals(
    input.imageDataUrl,
    input.title,
    input.description,
    input.color,
    input.clientHistogram
  );

  const combinedText = `${input.title} ${input.description} ${input.distinctiveMarks}`;
  const category = input.category ?? imageFeatures.detectedCategory ?? inferCategory(combinedText);
  const brand = input.brand ?? imageFeatures.detectedBrand ?? detectBrand(combinedText);
  const extractedKeywords = normalizeTokens(combinedText).slice(0, 14);

  const hiddenTraits =
    input.type === 'found'
      ? input.hiddenTraits && input.hiddenTraits.length > 0
        ? input.hiddenTraits
        : synthesizeHiddenTraits(
            input.title,
            input.description,
            input.distinctiveMarks,
            input.location.venueDetail,
            imageFeatures.ocrText
          )
      : [];

  const item: ItemReport = {
    id: itemId,
    type: input.type,
    reporterId: input.reporterId,
    reporterName: input.reporterName,
    title: input.title,
    description: input.description,
    category,
    brand,
    color: input.color,
    distinctiveMarks: input.distinctiveMarks,
    hiddenTraits,
    imageDataUrl: input.imageDataUrl,
    imageFeatures,
    location: input.location,
    occurredAt: input.occurredAt,
    createdAt: now,
    status: 'open',
    aiSummary: `${imageFeatures.visualNotes} Key identifiers: ${extractedKeywords.slice(0, 6).join(', ')}.`,
    extractedKeywords,
  };

  dbRepo.insertItem(item);

  addTrace(
    workflowRunId,
    'VISION_PARSE',
    'success',
    `Extracted multimodal DNA (${imageFeatures.provider})`,
    `Category=${category}, Brand=${brand ?? 'Unknown'}, Dominant colors=[${imageFeatures.dominantColors.join(', ')}], Keywords=${extractedKeywords.length}.`,
    itemId
  );

  const newMatches = runAutonomousMatchScan(itemId, workflowRunId);
  return { item, newMatches, workflowRunId };
}

export function runAutonomousMatchScan(
  targetItemId?: string,
  existingRunId?: string
): ItemMatch[] {
  const workflowRunId = existingRunId ?? newId('scan');
  const allItems = dbRepo.listItems();
  const candidates = targetItemId
    ? allItems.filter((i) => i.id === targetItemId)
    : allItems.filter((i) => i.status === 'open' || i.status === 'matched');

  const createdMatches: ItemMatch[] = [];

  for (const source of candidates) {
    if (source.status === 'recovered' || source.status === 'closed') continue;

    const oppositePool = allItems.filter(
      (other) =>
        other.type !== source.type &&
        other.status !== 'recovered' &&
        other.status !== 'closed' &&
        other.reporterId !== source.reporterId
    );

    addTrace(
      workflowRunId,
      'SEMANTIC_MATCH',
      'info',
      `Scanning ${oppositePool.length} active ${source.type === 'lost' ? 'FOUND' : 'LOST'} item(s) for "${source.title}"`,
      `Comparing image histograms, semantic embeddings, Haversine proximity, and timeline plausibility.`,
      source.id
    );

    for (const other of oppositePool) {
      const lostItem = source.type === 'lost' ? source : other;
      const foundItem = source.type === 'found' ? source : other;

      const existing = dbRepo.findMatchByPair(lostItem.id, foundItem.id);
      if (existing) continue;

      const scores = scoreItemPair(lostItem, foundItem);

      if (scores.overall >= AUTO_MATCH_THRESHOLD) {
        const questions = generateVerificationQuestions(lostItem, foundItem);
        const now = new Date().toISOString();
        const match: ItemMatch = {
          id: newId('mat'),
          lostItemId: lostItem.id,
          foundItemId: foundItem.id,
          status: 'notified',
          scores,
          questions,
          verificationConfidence: 0,
          agentDecisionReason: `Autonomous multi-factor match (${scores.overall}% composite: Image ${scores.imageScore}%, Text ${scores.descriptionScore}%, Location ${scores.locationScore}%, Time ${scores.timestampScore}%).`,
          recoveryPlan: null,
          createdAt: now,
          updatedAt: now,
        };

        dbRepo.insertMatch(match);
        if (lostItem.status === 'open') dbRepo.updateItemStatus(lostItem.id, 'matched');
        if (foundItem.status === 'open') dbRepo.updateItemStatus(foundItem.id, 'matched');

        addTrace(
          workflowRunId,
          'SPATIOTEMPORAL_RANK',
          'success',
          `Match discovered (${scores.overall}%): "${lostItem.title}" ↔ "${foundItem.title}"`,
          `Distance ${scores.distanceMeters}m, Time delta ${scores.timeDeltaHours}h. Generated ${questions.length} ownership challenge questions.`,
          source.id,
          match.id
        );

        // Autonomous notifications to both Owner and Finder
        dbRepo.insertNotification({
          id: newId('ntf'),
          userId: lostItem.reporterId,
          matchId: match.id,
          itemId: lostItem.id,
          type: 'verification_requested',
          title: `Potential Match Found (${scores.overall}% confidence)`,
          message: `Reclaim AI found a likely match for "${lostItem.title}" near ${foundItem.location.zoneName}. Answer ${questions.length} quick verification questions to unlock recovery.`,
          channel: 'in_app',
          read: false,
          createdAt: now,
        });

        dbRepo.insertNotification({
          id: newId('ntf'),
          userId: foundItem.reporterId,
          matchId: match.id,
          itemId: foundItem.id,
          type: 'match_found',
          title: `Owner Candidate Identified (${scores.overall}% match)`,
          message: `Your found "${foundItem.title}" matched a lost report by ${lostItem.reporterName}. Ownership verification is underway — confidential traits remain hidden.`,
          channel: 'in_app',
          read: false,
          createdAt: now,
        });

        addTrace(
          workflowRunId,
          'NOTIFY',
          'action',
          `Dispatched match & verification alerts to ${lostItem.reporterName} and ${foundItem.reporterName}`,
          `In-app + simulated SMS/email notifications queued for match ${match.id}.`,
          source.id,
          match.id
        );

        createdMatches.push(match);
      }
    }
  }

  return createdMatches;
}

export async function submitVerificationAnswers(
  matchId: string,
  answers: Array<{ questionId: string; answer: string }>
): Promise<ItemMatch> {
  const match = dbRepo.getMatch(matchId);
  if (!match) throw new Error('Match not found');

  const lostItem = dbRepo.getItem(match.lostItemId);
  const foundItem = dbRepo.getItem(match.foundItemId);
  if (!lostItem || !foundItem) throw new Error('Associated items missing');

  const workflowRunId = newId('verify');
  const answerMap = new Map(answers.map((a) => [a.questionId, a.answer]));

  const evaluatedQuestions: VerificationQuestion[] = [];
  for (const q of match.questions) {
    const userAnswer = answerMap.get(q.id) ?? q.userAnswer ?? '';
    const expected = q.expectedAnswer ?? foundItem.distinctiveMarks;
    const geminiEval = await verifyAnswerWithGemini(q.question, expected, userAnswer);
    const evaluation = geminiEval ?? evaluateAnswerLocally(expected, q.rubricKeywords, userAnswer);
    evaluatedQuestions.push({
      ...q,
      userAnswer,
      evaluation,
    });
  }

  const totalScore = evaluatedQuestions.reduce(
    (sum, q) => sum + (q.evaluation?.score ?? 0),
    0
  );
  const avgConfidence = Math.round(totalScore / Math.max(1, evaluatedQuestions.length));
  const now = new Date().toISOString();

  match.questions = evaluatedQuestions;
  match.verificationConfidence = avgConfidence;
  match.updatedAt = now;

  if (avgConfidence >= VERIFICATION_PASS_THRESHOLD) {
    match.status = 'recovery_in_progress';
    match.agentDecisionReason = `Ownership verified with ${avgConfidence}% confidence. Recovery workflow activated.`;
    match.recoveryPlan = match.recoveryPlan ?? buildRecoveryPlan(lostItem, foundItem);

    dbRepo.updateItemStatus(lostItem.id, 'recovery_scheduled');
    dbRepo.updateItemStatus(foundItem.id, 'recovery_scheduled');
    dbRepo.updateMatch(match);

    addTrace(
      workflowRunId,
      'OWNERSHIP_VERIFY',
      'success',
      `Ownership VERIFIED (${avgConfidence}%) for "${lostItem.title}"`,
      `Claimant ${lostItem.reporterName} passed confidential checks. Unlocking safe handover protocol.`,
      lostItem.id,
      match.id
    );

    addTrace(
      workflowRunId,
      'RECOVERY_COORDINATE',
      'action',
      `Assigned Safe Hub "${match.recoveryPlan.hubName}" + Handover PIN`,
      `Generated 3 meetup windows and 6-digit handover verification PIN for secure exchange.`,
      foundItem.id,
      match.id
    );

    dbRepo.insertNotification({
      id: newId('ntf'),
      userId: lostItem.reporterId,
      matchId: match.id,
      itemId: lostItem.id,
      type: 'recovery_ready',
      title: `Ownership Verified! Safe Pickup Ready`,
      message: `Your answers passed (${avgConfidence}%). Meet at ${match.recoveryPlan.hubName} — select a time slot and use PIN ${match.recoveryPlan.handoverPin} at handover.`,
      channel: 'in_app',
      read: false,
      createdAt: now,
    });

    dbRepo.insertNotification({
      id: newId('ntf'),
      userId: foundItem.reporterId,
      matchId: match.id,
      itemId: foundItem.id,
      type: 'verification_passed',
      title: `Owner Verified (${avgConfidence}%) — Coordinate Handover`,
      message: `${lostItem.reporterName} passed ownership verification for "${foundItem.title}". Confirm a time slot at ${match.recoveryPlan.hubName}.`,
      channel: 'in_app',
      read: false,
      createdAt: now,
    });
  } else if (avgConfidence >= 48 && match.status !== 'needs_followup') {
    // Agent autonomously generates 1 clarifying follow-up question!
    match.status = 'needs_followup';
    match.agentDecisionReason = `Borderline verification (${avgConfidence}%). Agent issued a clarifying follow-up question.`;

    const followUpFact = foundItem.distinctiveMarks || foundItem.description;
    match.questions.push({
      id: newId('vq'),
      question: `Follow-up check: Can you share any additional unique detail (e.g. exact brand, accessory, or what happened right before it went missing around ${foundItem.location.zoneName})?`,
      expectedAnswer: `${foundItem.brand ?? ''} ${followUpFact} ${foundItem.location.venueDetail}`,
      rubricKeywords: normalizeTokens(`${foundItem.brand ?? ''} ${followUpFact}`).slice(0, 8),
      difficulty: 'high',
    });

    dbRepo.updateItemStatus(lostItem.id, 'verifying');
    dbRepo.updateMatch(match);

    addTrace(
      workflowRunId,
      'QUESTION_GEN',
      'warning',
      `Borderline score (${avgConfidence}%) — issued clarifying follow-up`,
      `Requested deeper identifying detail before unlocking recovery for ${lostItem.reporterName}.`,
      lostItem.id,
      match.id
    );
  } else {
    match.status = 'rejected';
    match.agentDecisionReason = `Ownership verification failed (${avgConfidence}% confidence). Item remains protected with finder.`;
    dbRepo.updateItemStatus(lostItem.id, 'open');
    dbRepo.updateItemStatus(foundItem.id, 'open');
    dbRepo.updateMatch(match);

    addTrace(
      workflowRunId,
      'OWNERSHIP_VERIFY',
      'warning',
      `Verification REJECTED (${avgConfidence}%) for match ${match.id}`,
      `Claimant answers did not satisfy confidential item checks. Found item returned to open pool.`,
      foundItem.id,
      match.id
    );

    dbRepo.insertNotification({
      id: newId('ntf'),
      userId: lostItem.reporterId,
      matchId: match.id,
      itemId: lostItem.id,
      type: 'verification_failed',
      title: `Verification Unsuccessful (${avgConfidence}%)`,
      message: `Your responses did not match enough confidential details on "${foundItem.title}". Your lost report remains active for other matches.`,
      channel: 'in_app',
      read: false,
      createdAt: now,
    });
  }

  return match;
}

export function selectRecoverySlot(
  matchId: string,
  slot: string,
  hubId?: string
): ItemMatch {
  const match = dbRepo.getMatch(matchId);
  if (!match || !match.recoveryPlan) throw new Error('Recovery plan not initialized');

  if (hubId) {
    const hub = MAP_ZONES.find((z) => z.id === hubId && z.isSafeHub);
    if (hub) {
      match.recoveryPlan.hubId = hub.id;
      match.recoveryPlan.hubName = hub.name;
      match.recoveryPlan.hubAddress = hub.hubAddress ?? match.recoveryPlan.hubAddress;
      match.recoveryPlan.hubLat = hub.lat;
      match.recoveryPlan.hubLng = hub.lng;
    }
  }

  match.recoveryPlan.selectedSlot = slot;
  match.recoveryPlan.messages.push({
    id: newId('msg'),
    senderId: 'agent_reclaim',
    senderName: 'Reclaim AI Recovery Agent',
    senderRole: 'agent',
    text: `Pickup window locked: ${slot} at ${match.recoveryPlan.hubName}. Both parties have been synced. Verify the 6-digit PIN upon handover.`,
    createdAt: new Date().toISOString(),
  });
  match.updatedAt = new Date().toISOString();
  dbRepo.updateMatch(match);

  addTrace(
    newId('rec'),
    'RECOVERY_COORDINATE',
    'info',
    `Scheduled pickup at ${match.recoveryPlan.hubName}`,
    `Confirmed window: ${slot}.`,
    match.lostItemId,
    match.id
  );

  return match;
}

export function addRecoveryMessage(
  matchId: string,
  senderId: string,
  senderName: string,
  senderRole: 'owner' | 'finder',
  text: string
): ItemMatch {
  const match = dbRepo.getMatch(matchId);
  if (!match || !match.recoveryPlan) throw new Error('Recovery plan not initialized');

  const now = new Date().toISOString();
  match.recoveryPlan.messages.push({
    id: newId('msg'),
    senderId,
    senderName,
    senderRole,
    text,
    createdAt: now,
  });

  // Autonomous agent copilot chime-in on coordination cues
  const lower = text.toLowerCase();
  if (lower.includes('here') || lower.includes('arrived') || lower.includes('desk') || lower.includes('pin')) {
    match.recoveryPlan.messages.push({
      id: newId('msg'),
      senderId: 'agent_reclaim',
      senderName: 'Reclaim AI Recovery Agent',
      senderRole: 'agent',
      text: `Great — when you both meet at ${match.recoveryPlan.hubName}, enter Handover PIN ${match.recoveryPlan.handoverPin} in the Recovery panel to close the case and update trust scores.`,
      createdAt: new Date(Date.now() + 100).toISOString(),
    });
  } else if (lower.includes('locker') || lower.includes('drop') || lower.includes('attendant')) {
    match.recoveryPlan.messages.push({
      id: newId('msg'),
      senderId: 'agent_reclaim',
      senderName: 'Reclaim AI Recovery Agent',
      senderRole: 'agent',
      text: `Safe drop-off tip: If leaving the item with the ${match.recoveryPlan.hubName} attendant, log the claim ticket number here and share the Handover PIN once picked up.`,
      createdAt: new Date(Date.now() + 100).toISOString(),
    });
  }

  match.updatedAt = now;
  dbRepo.updateMatch(match);
  return match;
}

export function confirmHandover(matchId: string, pinAttempt: string): ItemMatch {
  const match = dbRepo.getMatch(matchId);
  if (!match || !match.recoveryPlan) throw new Error('Recovery plan not initialized');

  if (pinAttempt.trim() !== match.recoveryPlan.handoverPin) {
    throw new Error('Invalid Handover PIN. Please verify the 6-digit code with the other party.');
  }

  const now = new Date().toISOString();
  match.recoveryPlan.finderConfirmed = true;
  match.recoveryPlan.ownerConfirmed = true;
  match.status = 'recovered';
  match.agentDecisionReason = `Item successfully recovered at ${match.recoveryPlan.hubName} via PIN verification.`;
  match.recoveryPlan.messages.push({
    id: newId('msg'),
    senderId: 'agent_reclaim',
    senderName: 'Reclaim AI Recovery Agent',
    senderRole: 'agent',
    text: `Handover PIN verified! Both lost & found listings are now marked RECOVERED. Thank you for keeping the community honest!`,
    createdAt: now,
  });
  match.updatedAt = now;

  dbRepo.updateMatch(match);
  dbRepo.updateItemStatus(match.lostItemId, 'recovered');
  dbRepo.updateItemStatus(match.foundItemId, 'recovered');

  const lostItem = dbRepo.getItem(match.lostItemId);
  const foundItem = dbRepo.getItem(match.foundItemId);

  if (lostItem && foundItem) {
    for (const uid of [lostItem.reporterId, foundItem.reporterId]) {
      const user = dbRepo.getUser(uid);
      if (user) {
        dbRepo.upsertUser({ ...user, trustScore: Math.min(100, user.trustScore + 2) });
      }
      dbRepo.insertNotification({
        id: newId('ntf'),
        userId: uid,
        matchId: match.id,
        itemId: uid === lostItem.reporterId ? lostItem.id : foundItem.id,
        type: 'recovered',
        title: `Case Closed — Item Recovered!`,
        message: `"${lostItem.title}" has been verified as returned at ${match.recoveryPlan.hubName}. +2 Community Trust Score awarded.`,
        channel: 'in_app',
        read: false,
        createdAt: now,
      });
    }
  }

  addTrace(
    newId('done'),
    'HANDOVER_COMPLETE',
    'success',
    `Completed physical handover & closed case ${match.id}`,
    `PIN ${match.recoveryPlan.handoverPin} confirmed at ${match.recoveryPlan.hubName}.`,
    match.lostItemId,
    match.id
  );

  return match;
}

export function redactMatchForViewer(match: ItemMatch, viewerId: string): ItemMatch {
  const lostItem = dbRepo.getItem(match.lostItemId) ?? undefined;
  const rawFound = dbRepo.getItem(match.foundItemId) ?? undefined;

  const isPrivileged =
    viewerId === 'user_steward' ||
    (rawFound && rawFound.reporterId === viewerId) ||
    match.status === 'recovery_in_progress' ||
    match.status === 'recovered';

  const foundItem = rawFound
    ? {
        ...rawFound,
        hiddenTraits: isPrivileged ? rawFound.hiddenTraits : undefined,
      }
    : undefined;

  const redactedQuestions = match.questions.map((q) => ({
    ...q,
    expectedAnswer: viewerId === 'user_steward' ? q.expectedAnswer : undefined,
  }));

  return {
    ...match,
    questions: redactedQuestions,
    lostItem,
    foundItem,
  };
}
