export type BusinessUnit = "ACS" | "MEPF" | "S2B";

export type PublicConfig = {
  privacyEmail: string;
  readAloudPassage: string;
  repeatSentences: string[];
  listeningQuestions: string[];
  stepDurationsSec: number[];
  geminiConfigured: boolean;
};

export type CandidateRow = {
  inviteId: string;
  sessionId?: string;
  name: string;
  email: string;
  bu: BusinessUnit;
  date: string;
  status: string;
  totalScore: number | null;
  recommendation: string | null;
  flags: number;
  expiresAt: string;
  token: string;
};

export type Evidence = { task: string; timestamp?: string; quote: string };

export type ParameterScore = {
  id: string;
  rating: number;
  confidence: string;
  justification: string;
  evidence: Evidence[];
  weight: number;
  points: number;
  humanRating?: number;
  humanComment?: string;
};

export type Report = {
  weightedTotal: number;
  recommendation: string;
  confidence: string;
  humanReviewRequired: boolean;
  gates: { intelligibility: boolean; objection_handling: boolean; passed: boolean };
  parameters: ParameterScore[];
  model: {
    cefr_estimate: string;
    strengths: string[];
    risks: string[];
    panel_questions: string[];
    integrity_observations: string[];
    accent_profile: {
      general_american_similarity: number;
      markers: Array<{
        marker: string;
        severity: string;
        examples: string[];
        affects_intelligibility: boolean;
      }>;
      coaching_plan: string[];
    };
  };
  reviewer?: {
    reviewerName: string;
    date: string;
    decision: string;
    notes?: string;
    overrides: Array<{ id: string; rating: number; comment: string }>;
  };
};

export type SessionDetail = {
  id: string;
  status: string;
  candidateName: string;
  email: string;
  bu: BusinessUnit;
  startedAt?: string;
  completedAt?: string;
  followUpEmail: string;
  transcripts: {
    read_aloud?: string;
    repeat?: { reference: string; spoken?: string }[];
    listening?: { q1?: string; q2?: string };
    pitch?: string;
    roleplay?: Array<{ speaker: string; text: string; timestamp: string; startMs: number }>;
    email?: string;
  };
  integrityEvents: Array<{ type: string; at: string; detail?: string }>;
  integrityFlags: string[];
  metrics?: {
    wordsPerMinute: Record<string, number>;
    fillerWordCount: Record<string, number>;
    totalFillerWords: number;
    overallWpm: number;
  };
  audio: Array<{ id: string; task: string; durationMs?: number }>;
  audioDeletedAt?: string;
  scoringError?: string;
  prompts?: {
    readAloud: string;
    repeats: string[];
    voicemail: string;
    listeningQuestions: string[];
    pitch: string;
    roleplay: string;
    email: string;
  };
  report?: Report;
};

export type ScoringStatus = {
  timezone: string;
  hour: number;
  nextRun: string;
  pending: number;
  due: number;
  running: boolean;
};
