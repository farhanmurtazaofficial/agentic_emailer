export type ProfessorStatus =
  | "pending"
  | "draft"
  | "scheduled"
  | "sent"
  | "replied"
  | "followup_sent"
  | "interview"
  | "accepted"
  | "skipped"
  | "use_online_form";

export interface AttachmentFile {
  name: string;
  mimeType: string;
  size: number;
  base64: string; // data URL or raw base64
}

export interface Professor {
  id: number;
  track: string;
  country: string;
  university: string;
  tier_city: string;
  department: string;
  name: string;
  designation: string;
  email: string;
  faculty_url: string;
  scholar_url: string;
  match: string;
  paper: string;
  paper_url: string;
  limitation: string;
  subject: string;
  body: string;
  notes: string;
  attachments: AttachmentFile[];
  status: ProfessorStatus;
  scheduled_at: string | null;
  sent_at: string | null;
  replied_at: string | null;
  reply_snippet: string | null;
  followup_count: number;
  last_followup_at: string | null;
  updated_at?: string;
}

export interface CampaignConfig {
  id?: number;
  target_country: string;
  target_count: number;
  research_field: string;
  degree_program: string;
  intake_term: string;
  email_tone: string;
  professor_type: string;
  targeting_notes: string;
  sender_name: string;
  sender_email: string;
  sender_phone: string;
  notify_same_email: boolean;
  notify_email: string;
  test_mode: boolean;
  test_email: string;
  cv_filename: string | null;
  cv_drive_url: string | null;
  cv_base64: string | null;
  has_cv_pdf?: boolean;
  daily_send_limit: number;
  followup_after_days: number;
  max_followups: number;
  setup_completed: boolean;
  updated_at?: string;
}

export interface AppUser {
  id: number;
  username: string;
  email: string;
  password_hash: string;
  role: "admin" | "user";
  status: "pending" | "approved" | "rejected";
  created_at?: string;
  approved_at?: string | null;
}

export interface MailLog {
  id?: number;
  professor_id: number | null;
  action: string;
  summary: string;
  status: "ok" | "error" | "dry_run" | "test_mode";
  created_at?: string;
}

export interface OutreachStats {
  total: number;
  pending: number;
  draft: number;
  scheduled: number;
  sent_total: number;
  awaiting_reply: number;
  replied: number;
  followups_sent: number;
  interview: number;
  accepted: number;
  use_online_form: number;
  skipped: number;
}

export interface CountryMetric {
  country: string;
  total: number;
  pending: number;
  scheduled: number;
  sent: number;
}
