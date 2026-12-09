import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { MAP_ZONES } from '../shared/locations.js';
import { dbRepo } from './db/database.js';
import {
  addRecoveryMessage,
  AUTO_MATCH_THRESHOLD,
  confirmHandover,
  ingestAndProcessItem,
  redactMatchForViewer,
  runAutonomousMatchScan,
  selectRecoverySlot,
  submitVerificationAnswers,
  VERIFICATION_PASS_THRESHOLD,
} from './ai/agentWorkflow.js';
import {
  getActiveModelName,
  isGeminiConfigured,
  setRuntimeGeminiKey,
} from './ai/geminiClient.js';

export function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '12mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      geminiConfigured: isGeminiConfigured(),
      activeModel: getActiveModelName(),
    });
  });

  app.get('/api/bootstrap', (req, res) => {
    const viewerId = String(req.query.viewerId || 'user_alex');
    const users = dbRepo.listUsers();
    const rawItems = dbRepo.listItems();
    const rawMatches = dbRepo.listMatches();

    const verifiedItemIds = new Set<string>();
    for (const m of rawMatches) {
      if (m.status === 'recovery_in_progress' || m.status === 'recovered') {
        verifiedItemIds.add(m.foundItemId);
      }
    }

    // Strip hiddenTraits from found items unless viewer is the finder, steward, or verified owner
    const items = rawItems.map((item) => {
      if (item.type === 'lost') return item;
      const canSeeSecrets =
        viewerId === 'user_steward' ||
        item.reporterId === viewerId ||
        verifiedItemIds.has(item.id);
      return {
        ...item,
        hiddenTraits: canSeeSecrets ? item.hiddenTraits : undefined,
      };
    });

    const matches = rawMatches.map((m) => redactMatchForViewer(m, viewerId));
    const notifications = dbRepo.listNotifications(
      viewerId === 'user_steward' ? undefined : viewerId
    );
    const traces = dbRepo.listTraces(80);

    res.json({
      users,
      items,
      matches,
      notifications,
      traces,
      zones: MAP_ZONES,
      settings: {
        geminiConfigured: isGeminiConfigured(),
        activeModel: getActiveModelName(),
        autoMatchThreshold: AUTO_MATCH_THRESHOLD,
        verificationPassThreshold: VERIFICATION_PASS_THRESHOLD,
      },
    });
  });

  app.post('/api/settings/gemini', (req, res) => {
    const { apiKey } = req.body as { apiKey?: string | null };
    setRuntimeGeminiKey(apiKey ?? null);
    res.json({
      geminiConfigured: isGeminiConfigured(),
      activeModel: getActiveModelName(),
    });
  });

  app.post('/api/items', async (req, res) => {
    try {
      const body = req.body as Record<string, unknown>;
      const type = body.type === 'found' ? 'found' : 'lost';
      const title = String(body.title ?? '').trim();
      const description = String(body.description ?? '').trim();
      const reporterId = String(body.reporterId ?? 'user_alex');
      const reporter = dbRepo.getUser(reporterId);
      const reporterName = reporter?.name ?? String(body.reporterName ?? 'Community Member');

      if (!title || !description) {
        res.status(400).json({ error: 'Title and description are required.' });
        return;
      }

      const loc = (body.location as Record<string, unknown> | undefined) ?? {};
      const result = await ingestAndProcessItem({
        type,
        reporterId,
        reporterName,
        title,
        description,
        category: body.category as never,
        brand: body.brand ? String(body.brand) : null,
        color: String(body.color ?? 'Unspecified'),
        distinctiveMarks: String(body.distinctiveMarks ?? ''),
        hiddenTraits: Array.isArray(body.hiddenTraits) ? (body.hiddenTraits as never) : undefined,
        imageDataUrl: String(body.imageDataUrl ?? ''),
        clientHistogram: Array.isArray(body.clientHistogram)
          ? (body.clientHistogram as number[])
          : undefined,
        location: {
          lat: Number(loc.lat ?? MAP_ZONES[0].lat),
          lng: Number(loc.lng ?? MAP_ZONES[0].lng),
          zoneName: String(loc.zoneName ?? MAP_ZONES[0].name),
          venueDetail: String(loc.venueDetail ?? ''),
        },
        occurredAt: String(body.occurredAt ?? new Date().toISOString()),
      });

      res.status(201).json({
        item: result.item,
        newMatches: result.newMatches.map((m) => redactMatchForViewer(m, reporterId)),
        workflowRunId: result.workflowRunId,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to process item report',
      });
    }
  });

  app.post('/api/agent/scan', (req, res) => {
    const viewerId = String(req.query.viewerId || 'user_alex');
    const newMatches = runAutonomousMatchScan();
    res.json({
      count: newMatches.length,
      newMatches: newMatches.map((m) => redactMatchForViewer(m, viewerId)),
    });
  });

  app.post('/api/matches/:id/verify', async (req, res) => {
    try {
      const viewerId = String(req.query.viewerId || 'user_alex');
      const { answers } = req.body as {
        answers?: Array<{ questionId: string; answer: string }>;
      };
      if (!Array.isArray(answers) || answers.length === 0) {
        res.status(400).json({ error: 'Answers array is required.' });
        return;
      }
      const updated = await submitVerificationAnswers(req.params.id, answers);
      res.json({ match: redactMatchForViewer(updated, viewerId) });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Verification failed',
      });
    }
  });

  app.post('/api/matches/:id/recovery/slot', (req, res) => {
    try {
      const viewerId = String(req.query.viewerId || 'user_alex');
      const { slot, hubId } = req.body as { slot: string; hubId?: string };
      const updated = selectRecoverySlot(req.params.id, slot, hubId);
      res.json({ match: redactMatchForViewer(updated, viewerId) });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to update slot',
      });
    }
  });

  app.post('/api/matches/:id/recovery/message', (req, res) => {
    try {
      const viewerId = String(req.query.viewerId || 'user_alex');
      const { senderId, text } = req.body as { senderId: string; text: string };
      if (!text || !text.trim()) {
        res.status(400).json({ error: 'Message text is required.' });
        return;
      }
      const match = dbRepo.getMatch(req.params.id);
      if (!match) {
        res.status(404).json({ error: 'Match not found' });
        return;
      }
      const lost = dbRepo.getItem(match.lostItemId);
      const user = dbRepo.getUser(senderId);
      const role = lost?.reporterId === senderId ? 'owner' : 'finder';
      const updated = addRecoveryMessage(
        req.params.id,
        senderId,
        user?.name ?? 'Participant',
        role,
        text.trim()
      );
      res.json({ match: redactMatchForViewer(updated, viewerId) });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to send message',
      });
    }
  });

  app.post('/api/matches/:id/recovery/confirm', (req, res) => {
    try {
      const viewerId = String(req.query.viewerId || 'user_alex');
      const { pin } = req.body as { pin: string };
      const updated = confirmHandover(req.params.id, String(pin ?? ''));
      res.json({ match: redactMatchForViewer(updated, viewerId) });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'PIN verification failed',
      });
    }
  });

  app.post('/api/notifications/:id/read', (req, res) => {
    dbRepo.markNotificationRead(req.params.id);
    res.json({ ok: true });
  });

  app.post('/api/notifications/read-all', (req, res) => {
    const userId = String(req.body?.userId || 'user_alex');
    dbRepo.markAllNotificationsRead(userId);
    res.json({ ok: true });
  });

  // Serve built frontend if available
  const distDir = path.resolve(process.cwd(), 'dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return app;
}
