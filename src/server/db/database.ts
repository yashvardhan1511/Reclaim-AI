import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AgentTraceEvent,
  HiddenTrait,
  ImageFeatures,
  ItemMatch,
  ItemReport,
  MatchScoreBreakdown,
  NotificationItem,
  RecoveryPlan,
  UserPersona,
  VerificationQuestion,
  GeoPoint,
} from '../../shared/types.js';

let dbInstance: DatabaseSync | null = null;

export function getDb(dbPath?: string): DatabaseSync {
  if (dbInstance) return dbInstance;
  const resolved = dbPath ?? path.resolve(process.cwd(), 'data', 'reclaim.db');
  if (resolved !== ':memory:') {
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
  }
  const db = new DatabaseSync(resolved);
  initSchema(db);
  dbInstance = db;
  return db;
}

export function resetDbForTests(): DatabaseSync {
  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
      // ignore
    }
    dbInstance = null;
  }
  return getDb(':memory:');
}

function initSchema(db: DatabaseSync): void {
  db.exec(`
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      role TEXT NOT NULL,
      avatar_color TEXT NOT NULL,
      trust_score INTEGER NOT NULL,
      default_zone TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS items (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      reporter_id TEXT NOT NULL,
      reporter_name TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL,
      brand TEXT,
      color TEXT NOT NULL,
      distinctive_marks TEXT NOT NULL,
      hidden_traits_json TEXT NOT NULL,
      image_data_url TEXT NOT NULL,
      image_features_json TEXT,
      location_json TEXT NOT NULL,
      occurred_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      status TEXT NOT NULL,
      ai_summary TEXT NOT NULL,
      extracted_keywords_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS matches (
      id TEXT PRIMARY KEY,
      lost_item_id TEXT NOT NULL,
      found_item_id TEXT NOT NULL,
      status TEXT NOT NULL,
      scores_json TEXT NOT NULL,
      questions_json TEXT NOT NULL,
      verification_confidence INTEGER NOT NULL,
      agent_decision_reason TEXT NOT NULL,
      recovery_plan_json TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(lost_item_id, found_item_id)
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      match_id TEXT,
      item_id TEXT,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      channel TEXT NOT NULL,
      read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS agent_traces (
      id TEXT PRIMARY KEY,
      workflow_run_id TEXT NOT NULL,
      step TEXT NOT NULL,
      status TEXT NOT NULL,
      summary TEXT NOT NULL,
      detail TEXT NOT NULL,
      related_item_id TEXT,
      related_match_id TEXT,
      created_at TEXT NOT NULL
    );
  `);
}

function rowToUser(row: Record<string, unknown>): UserPersona {
  return {
    id: String(row.id),
    name: String(row.name),
    email: String(row.email),
    phone: String(row.phone),
    role: row.role as UserPersona['role'],
    avatarColor: String(row.avatar_color),
    trustScore: Number(row.trust_score),
    defaultZone: String(row.default_zone),
  };
}

function rowToItem(row: Record<string, unknown>): ItemReport {
  return {
    id: String(row.id),
    type: row.type as ItemReport['type'],
    reporterId: String(row.reporter_id),
    reporterName: String(row.reporter_name),
    title: String(row.title),
    description: String(row.description),
    category: row.category as ItemReport['category'],
    brand: row.brand ? String(row.brand) : null,
    color: String(row.color),
    distinctiveMarks: String(row.distinctive_marks),
    hiddenTraits: JSON.parse(String(row.hidden_traits_json)) as HiddenTrait[],
    imageDataUrl: String(row.image_data_url),
    imageFeatures: row.image_features_json
      ? (JSON.parse(String(row.image_features_json)) as ImageFeatures)
      : null,
    location: JSON.parse(String(row.location_json)) as GeoPoint,
    occurredAt: String(row.occurred_at),
    createdAt: String(row.created_at),
    status: row.status as ItemReport['status'],
    aiSummary: String(row.ai_summary),
    extractedKeywords: JSON.parse(String(row.extracted_keywords_json)) as string[],
  };
}

function rowToMatch(row: Record<string, unknown>): ItemMatch {
  return {
    id: String(row.id),
    lostItemId: String(row.lost_item_id),
    foundItemId: String(row.found_item_id),
    status: row.status as ItemMatch['status'],
    scores: JSON.parse(String(row.scores_json)) as MatchScoreBreakdown,
    questions: JSON.parse(String(row.questions_json)) as VerificationQuestion[],
    verificationConfidence: Number(row.verification_confidence),
    agentDecisionReason: String(row.agent_decision_reason),
    recoveryPlan: row.recovery_plan_json
      ? (JSON.parse(String(row.recovery_plan_json)) as RecoveryPlan)
      : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function rowToNotification(row: Record<string, unknown>): NotificationItem {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    matchId: row.match_id ? String(row.match_id) : null,
    itemId: row.item_id ? String(row.item_id) : null,
    type: row.type as NotificationItem['type'],
    title: String(row.title),
    message: String(row.message),
    channel: row.channel as NotificationItem['channel'],
    read: Boolean(row.read),
    createdAt: String(row.created_at),
  };
}

function rowToTrace(row: Record<string, unknown>): AgentTraceEvent {
  return {
    id: String(row.id),
    workflowRunId: String(row.workflow_run_id),
    step: row.step as AgentTraceEvent['step'],
    status: row.status as AgentTraceEvent['status'],
    summary: String(row.summary),
    detail: String(row.detail),
    relatedItemId: row.related_item_id ? String(row.related_item_id) : undefined,
    relatedMatchId: row.related_match_id ? String(row.related_match_id) : undefined,
    createdAt: String(row.created_at),
  };
}

export const dbRepo = {
  listUsers(): UserPersona[] {
    const db = getDb();
    const rows = db.prepare('SELECT * FROM users ORDER BY name ASC').all() as Record<string, unknown>[];
    return rows.map(rowToUser);
  },

  upsertUser(user: UserPersona): void {
    const db = getDb();
    db.prepare(`
      INSERT INTO users (id, name, email, phone, role, avatar_color, trust_score, default_zone)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        email = excluded.email,
        phone = excluded.phone,
        role = excluded.role,
        avatar_color = excluded.avatar_color,
        trust_score = excluded.trust_score,
        default_zone = excluded.default_zone
    `).run(
      user.id,
      user.name,
      user.email,
      user.phone,
      user.role,
      user.avatarColor,
      user.trustScore,
      user.defaultZone
    );
  },

  getUser(id: string): UserPersona | null {
    const db = getDb();
    const row = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    return row ? rowToUser(row) : null;
  },

  listItems(type?: 'lost' | 'found'): ItemReport[] {
    const db = getDb();
    const rows = type
      ? (db.prepare('SELECT * FROM items WHERE type = ? ORDER BY created_at DESC').all(type) as Record<string, unknown>[])
      : (db.prepare('SELECT * FROM items ORDER BY created_at DESC').all() as Record<string, unknown>[]);
    return rows.map(rowToItem);
  },

  getItem(id: string): ItemReport | null {
    const db = getDb();
    const row = db.prepare('SELECT * FROM items WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    return row ? rowToItem(row) : null;
  },

  insertItem(item: ItemReport): void {
    const db = getDb();
    db.prepare(`
      INSERT INTO items (
        id, type, reporter_id, reporter_name, title, description, category,
        brand, color, distinctive_marks, hidden_traits_json, image_data_url,
        image_features_json, location_json, occurred_at, created_at, status,
        ai_summary, extracted_keywords_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      item.id,
      item.type,
      item.reporterId,
      item.reporterName,
      item.title,
      item.description,
      item.category,
      item.brand,
      item.color,
      item.distinctiveMarks,
      JSON.stringify(item.hiddenTraits ?? []),
      item.imageDataUrl,
      item.imageFeatures ? JSON.stringify(item.imageFeatures) : null,
      JSON.stringify(item.location),
      item.occurredAt,
      item.createdAt,
      item.status,
      item.aiSummary,
      JSON.stringify(item.extractedKeywords)
    );
  },

  updateItemStatus(id: string, status: ItemReport['status']): void {
    const db = getDb();
    db.prepare('UPDATE items SET status = ? WHERE id = ?').run(status, id);
  },

  listMatches(): ItemMatch[] {
    const db = getDb();
    const rows = db.prepare('SELECT * FROM matches ORDER BY updated_at DESC').all() as Record<string, unknown>[];
    return rows.map(rowToMatch);
  },

  getMatch(id: string): ItemMatch | null {
    const db = getDb();
    const row = db.prepare('SELECT * FROM matches WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    return row ? rowToMatch(row) : null;
  },

  findMatchByPair(lostItemId: string, foundItemId: string): ItemMatch | null {
    const db = getDb();
    const row = db
      .prepare('SELECT * FROM matches WHERE lost_item_id = ? AND found_item_id = ?')
      .get(lostItemId, foundItemId) as Record<string, unknown> | undefined;
    return row ? rowToMatch(row) : null;
  },

  insertMatch(match: ItemMatch): void {
    const db = getDb();
    db.prepare(`
      INSERT INTO matches (
        id, lost_item_id, found_item_id, status, scores_json, questions_json,
        verification_confidence, agent_decision_reason, recovery_plan_json,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      match.id,
      match.lostItemId,
      match.foundItemId,
      match.status,
      JSON.stringify(match.scores),
      JSON.stringify(match.questions),
      match.verificationConfidence,
      match.agentDecisionReason,
      match.recoveryPlan ? JSON.stringify(match.recoveryPlan) : null,
      match.createdAt,
      match.updatedAt
    );
  },

  updateMatch(match: ItemMatch): void {
    const db = getDb();
    db.prepare(`
      UPDATE matches SET
        status = ?,
        scores_json = ?,
        questions_json = ?,
        verification_confidence = ?,
        agent_decision_reason = ?,
        recovery_plan_json = ?,
        updated_at = ?
      WHERE id = ?
    `).run(
      match.status,
      JSON.stringify(match.scores),
      JSON.stringify(match.questions),
      match.verificationConfidence,
      match.agentDecisionReason,
      match.recoveryPlan ? JSON.stringify(match.recoveryPlan) : null,
      match.updatedAt,
      match.id
    );
  },

  listNotifications(userId?: string): NotificationItem[] {
    const db = getDb();
    const rows = userId
      ? (db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC').all(userId) as Record<string, unknown>[])
      : (db.prepare('SELECT * FROM notifications ORDER BY created_at DESC').all() as Record<string, unknown>[]);
    return rows.map(rowToNotification);
  },

  insertNotification(n: NotificationItem): void {
    const db = getDb();
    db.prepare(`
      INSERT INTO notifications (id, user_id, match_id, item_id, type, title, message, channel, read, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      n.id,
      n.userId,
      n.matchId,
      n.itemId,
      n.type,
      n.title,
      n.message,
      n.channel,
      n.read ? 1 : 0,
      n.createdAt
    );
  },

  markNotificationRead(id: string): void {
    const db = getDb();
    db.prepare('UPDATE notifications SET read = 1 WHERE id = ?').run(id);
  },

  markAllNotificationsRead(userId: string): void {
    const db = getDb();
    db.prepare('UPDATE notifications SET read = 1 WHERE user_id = ?').run(userId);
  },

  listTraces(limit = 60): AgentTraceEvent[] {
    const db = getDb();
    const rows = db
      .prepare('SELECT * FROM agent_traces ORDER BY created_at DESC LIMIT ?')
      .all(limit) as Record<string, unknown>[];
    return rows.map(rowToTrace);
  },

  insertTrace(t: AgentTraceEvent): void {
    const db = getDb();
    db.prepare(`
      INSERT INTO agent_traces (
        id, workflow_run_id, step, status, summary, detail,
        related_item_id, related_match_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      t.id,
      t.workflowRunId,
      t.step,
      t.status,
      t.summary,
      t.detail,
      t.relatedItemId ?? null,
      t.relatedMatchId ?? null,
      t.createdAt
    );
  },
};
