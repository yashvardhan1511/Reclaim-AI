export type ItemType = 'lost' | 'found';

export type ItemCategory =
  | 'electronics'
  | 'bags'
  | 'accessories'
  | 'documents'
  | 'keys'
  | 'apparel'
  | 'other';

export type ItemStatus =
  | 'open'
  | 'matched'
  | 'verifying'
  | 'recovery_scheduled'
  | 'recovered'
  | 'closed';

export type MatchStatus =
  | 'candidate'
  | 'notified'
  | 'verifying'
  | 'needs_followup'
  | 'verified'
  | 'rejected'
  | 'recovery_in_progress'
  | 'recovered';

export interface UserPersona {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: 'member' | 'steward';
  avatarColor: string;
  trustScore: number;
  defaultZone: string;
}

export interface GeoPoint {
  lat: number;
  lng: number;
  zoneName: string;
  venueDetail: string;
}

export interface ImageFeatures {
  dominantColors: string[];
  colorHistogram: number[];
  detectedCategory: ItemCategory;
  detectedBrand: string | null;
  detectedLabels: string[];
  visualNotes: string;
  ocrText: string | null;
  aspectRatio: number;
  brightness: number;
  provider: 'gemini-vision' | 'local-cv';
}

export interface HiddenTrait {
  id: string;
  category: 'markings' | 'contents' | 'accessory' | 'identifier' | 'screen';
  questionHint: string;
  secretFact: string;
}

export interface ItemReport {
  id: string;
  type: ItemType;
  reporterId: string;
  reporterName: string;
  title: string;
  description: string;
  category: ItemCategory;
  brand: string | null;
  color: string;
  distinctiveMarks: string;
  hiddenTraits?: HiddenTrait[];
  imageDataUrl: string;
  imageFeatures: ImageFeatures | null;
  location: GeoPoint;
  occurredAt: string;
  createdAt: string;
  status: ItemStatus;
  aiSummary: string;
  extractedKeywords: string[];
}

export interface MatchScoreBreakdown {
  overall: number;
  imageScore: number;
  descriptionScore: number;
  locationScore: number;
  timestampScore: number;
  distanceMeters: number;
  timeDeltaHours: number;
  reasoning: string[];
  matchedAttributes: string[];
  discrepancies: string[];
}

export interface QuestionEvaluation {
  score: number;
  verdict: 'pass' | 'partial' | 'fail';
  rationale: string;
}

export interface VerificationQuestion {
  id: string;
  question: string;
  expectedAnswer?: string;
  rubricKeywords: string[];
  difficulty: 'medium' | 'high';
  userAnswer?: string;
  evaluation?: QuestionEvaluation;
}

export interface RecoveryMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderRole: 'agent' | 'owner' | 'finder';
  text: string;
  createdAt: string;
}

export interface RecoveryPlan {
  hubId: string;
  hubName: string;
  hubAddress: string;
  hubLat: number;
  hubLng: number;
  proposedSlots: string[];
  selectedSlot: string | null;
  handoverPin: string;
  finderConfirmed: boolean;
  ownerConfirmed: boolean;
  messages: RecoveryMessage[];
}

export interface ItemMatch {
  id: string;
  lostItemId: string;
  foundItemId: string;
  status: MatchStatus;
  scores: MatchScoreBreakdown;
  questions: VerificationQuestion[];
  verificationConfidence: number;
  agentDecisionReason: string;
  recoveryPlan: RecoveryPlan | null;
  createdAt: string;
  updatedAt: string;
  lostItem?: ItemReport;
  foundItem?: ItemReport;
}

export interface NotificationItem {
  id: string;
  userId: string;
  matchId: string | null;
  itemId: string | null;
  type:
    | 'match_found'
    | 'verification_requested'
    | 'verification_passed'
    | 'verification_failed'
    | 'recovery_ready'
    | 'recovered';
  title: string;
  message: string;
  channel: 'in_app' | 'email_sim' | 'sms_sim';
  read: boolean;
  createdAt: string;
}

export type AgentStepType =
  | 'INGEST'
  | 'VISION_PARSE'
  | 'SEMANTIC_MATCH'
  | 'SPATIOTEMPORAL_RANK'
  | 'NOTIFY'
  | 'QUESTION_GEN'
  | 'OWNERSHIP_VERIFY'
  | 'RECOVERY_COORDINATE'
  | 'HANDOVER_COMPLETE';

export interface AgentTraceEvent {
  id: string;
  workflowRunId: string;
  step: AgentStepType;
  status: 'info' | 'success' | 'warning' | 'action';
  summary: string;
  detail: string;
  relatedItemId?: string;
  relatedMatchId?: string;
  createdAt: string;
}

export interface MapZone {
  id: string;
  name: string;
  shortName: string;
  lat: number;
  lng: number;
  x: number; // 0..100 SVG coordinate
  y: number; // 0..100 SVG coordinate
  kind: 'transit' | 'library' | 'plaza' | 'cafe' | 'academic' | 'park';
  isSafeHub?: boolean;
  hubAddress?: string;
}

export interface PlatformSettings {
  geminiConfigured: boolean;
  activeModel: string;
  autoMatchThreshold: number;
  verificationPassThreshold: number;
}
