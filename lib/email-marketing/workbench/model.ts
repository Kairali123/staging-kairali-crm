export type Phase =
  | "draft"
  | "corrections"
  | "tested"
  | "approved"
  | "scheduled"
  | "sending"
  | "sent"
  | "paused";
export type Provider = "smtp" | "brevo" | "sendgrid";
export interface Check {
  key: string;
  label: string;
  level: "pass" | "warning" | "block";
  detail: string;
}
export interface TestRun {
  id: string;
  version: number;
  recipient: string;
  at: string;
  state: "accepted" | "rejected" | "uncertain";
  messageId?: string;
  confirmedAt?: string;
}
export interface Campaign {
  id: string;
  revision: number;
  version: number;
  name: string;
  brand: string;
  subject: string;
  preheader: string;
  html: string;
  text: string;
  source: { kind: string; reference: string };
  status: Phase;
  createdAt: string;
  updatedAt: string;
  provider: Provider;
  from: string;
  fromName: string;
  replyTo: string;
  postalAddress: string;
  assets?: { cid: string; content: string; mime: string; name: string }[];
  checks: Check[];
  linkResults: {
    url: string;
    ok: boolean;
    status?: number;
    checkedAt: string;
  }[];
  attestations: {
    desktop: boolean;
    mobile: boolean;
    content: boolean;
    imageRights: boolean;
    senderAuth: boolean;
  };
  tests: TestRun[];
  approval?: { by: string; at: string; digest: string };
  scheduledAt?: string;
  plannedAt?: string;
  audienceImporting?: boolean;
  mode: "test" | "audience";
  testRecipient: string;
  audienceSource: string;
  audienceVersion: number;
  audit: { at: string; by: string; action: string }[];
}
export interface Contact {
  email: string;
  consent: boolean;
  source: string;
  consentAt: string;
  suppressed?: string;
}
export interface Job {
  id: string;
  campaignId: string;
  email: string;
  state:
    | "queued"
    | "processing"
    | "accepted"
    | "rejected"
    | "uncertain"
    | "suppressed";
  token: string;
  mode: "test" | "audience";
  version: number;
  messageId?: string;
  createdAt: string;
  updatedAt: string;
}
export interface Event {
  id: string;
  campaignId: string;
  jobId: string;
  type: "delivered" | "open" | "click" | "bounce" | "complaint" | "unsubscribe";
  at: string;
  url?: string;
}
export interface HistoryRow {
  id: string;
  date: string;
  name: string;
  subject: string;
  templateUrl: string;
  audience: string;
  sent: number;
  recipients: number;
  pending: number;
  delivered: number;
  failed: number;
  opens: number;
  clicks: number;
  unsubscribed: number;
  complaints: number;
  sourceRow: number;
  sourceUrl?: string;
  source: string;
}
export interface Settings {
  cadence: {
    active: boolean;
    days: number[];
    time: string;
    monthsAhead: number;
  };
  intake: {
    active: boolean;
    label: string;
    senders: string[];
    gmailEmail?: string;
    refreshToken?: string;
    lastScan?: string;
    lastError?: string;
    seen: string[];
  };
  sender: {
    provider: Provider;
    from: string;
    fromName: string;
    replyTo: string;
    postalAddress: string;
  };
  heartbeat?: string;
}
export function defaults(): Settings {
  return {
    cadence: { active: false, days: [5, 20], time: "10:00", monthsAhead: 3 },
    intake: {
      active: false,
      label: "WhyAyurveda-Newsletter",
      senders: ["director@kairali.com"],
      seen: [],
    },
    sender: {
      provider: "smtp",
      from: "",
      fromName: "Kairali Ayurvedic Group",
      replyTo: "",
      postalAddress: "",
    },
  };
}
