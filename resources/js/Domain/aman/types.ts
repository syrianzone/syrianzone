export type AmanTrackId =
  | 'fintech'
  | 'post_sanctions'
  | 'social'
  | 'privacy'
  | 'misinfo'
  | 'first_aid';

export interface AmanTrackMeta {
  id: AmanTrackId;
  title: string;
  shortTitle: string;
  description: string;
}

export interface AmanRelatedLink {
  label: string;
  href: string;
}

export type AmanReelChannel =
  | 'whatsapp'
  | 'sms'
  | 'facebook'
  | 'browser'
  | 'telegram'
  | 'call'
  | 'store';

export interface AmanReelChoice {
  id: 'a' | 'b';
  label: string;
  isSafe: boolean;
}

export interface AmanReel {
  id: string;
  track: AmanTrackId;
  audioUrl: string | null;
  channel: AmanReelChannel;
  sender: string;
  senderMeta: string;
  hookTitle: string;
  scenarioText: string;
  suspiciousBadge: string;
  choices: [AmanReelChoice, AmanReelChoice];
  clueHighlight: string;
  explanation: string;
  goldenRule: string;
  familyShareText: string;
  relatedLink?: AmanRelatedLink;
}

export type AmanSimulatorApp =
  | 'whatsapp'
  | 'video_call'
  | 'browser_sms'
  | 'telegram_apk'
  | 'card_checkout'
  | 'facebook_post';

export type AmanSimulatorMode = 'action' | 'red_flags';

export type AmanGaugeId = 'wallet' | 'accounts' | 'privacy';

export type AmanMockElementKind =
  | 'sender'
  | 'url_bar'
  | 'banner'
  | 'message'
  | 'input_field'
  | 'attachment'
  | 'cta_button';

export interface AmanSimulatorMockElement {
  id: string;
  kind: AmanMockElementKind;
  label: string;
  value: string;
  isRedFlag: boolean;
  flagExplanation?: string;
  benignNote?: string;
}

export interface AmanSimulatorMockData {
  headerTitle: string;
  headerSubtitle: string;
  badgeText?: string;
  messageText?: string;
  secondaryText?: string;
  ctaPreview?: string;
  mockElements?: AmanSimulatorMockElement[];
}

export interface AmanSimulatorChoice {
  id: string;
  label: string;
  isSafe: boolean;
  /** Safety points impacted on the scenario gauge (0 when safe, positive risk impact when trapped). */
  riskImpact: number;
  feedback: string;
}

export interface AmanSimulatorScenario {
  id: string;
  order: number;
  timeLabel: string;
  track: AmanTrackId;
  app: AmanSimulatorApp;
  mode: AmanSimulatorMode;
  audioUrl: string | null;
  title: string;
  prompt: string;
  gauge: AmanGaugeId;
  mockData: AmanSimulatorMockData;
  choices?: AmanSimulatorChoice[];
  redFlagsRequired?: number;
  safeFeedback: string;
  trappedFeedback: string;
  takeaway: string;
  relatedLink?: AmanRelatedLink;
}

export type AmanFirstAidId =
  | 'otp_shared'
  | 'suspicious_link_apk'
  | 'whatsapp_hijacked'
  | 'money_sent'
  | 'card_exposed'
  | 'extortion';

export interface AmanFirstAidStep {
  title: string;
  detail: string;
}

export interface AmanFirstAidContact {
  label: string;
  value: string;
  kind: 'phone' | 'email' | 'link';
  href?: string;
  note?: string;
}

export interface AmanFirstAidScenario {
  id: AmanFirstAidId;
  title: string;
  subtitle: string;
  urgencyLevel: 'critical' | 'high';
  calmReassurance: string;
  immediateSteps: AmanFirstAidStep[];
  doNotDo: string[];
  contacts: AmanFirstAidContact[];
}

export type AmanChecklistId =
  | 'post_sanctions_cleanup'
  | 'whatsapp_lockdown'
  | 'wallet_card_safety'
  | 'parents_phone_setup';

export interface AmanChecklistItem {
  id: string;
  title: string;
  howTo: string;
  whyItMatters: string;
  relatedLink?: AmanRelatedLink;
}

export interface AmanChecklist {
  id: AmanChecklistId;
  title: string;
  subtitle: string;
  estimatedMinutes: number;
  audienceHint: string;
  items: AmanChecklistItem[];
}

export interface AmanItemStat {
  safe: number;
  trapped: number;
}

export interface AmanStats {
  items: Record<string, AmanItemStat>;
  simulator_scores: Record<string, number>;
  total_runs: number;
  average_score: number | null;
}

export interface AmanRankTier {
  id: string;
  title: string;
  subtitle: string;
}

export interface AmanSimulatorAnswerRecord {
  scenarioId: string;
  isSafe: boolean;
  riskImpact: number;
  choiceId?: string;
  foundFlags?: string[];
}

export interface AmanSavedSimulatorRun {
  currentIndex: number;
  answers: AmanSimulatorAnswerRecord[];
  phase: 'playing' | 'feedback' | 'results';
  resultSubmitted?: boolean;
}

export interface AmanReelsProgress {
  answered: Record<string, { choiceId: 'a' | 'b'; isSafe: boolean }>;
  activeTrack: AmanTrackId | 'all';
}
