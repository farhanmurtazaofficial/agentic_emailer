import { createClient, SupabaseClient } from "@supabase/supabase-js";
import seedData from "@/data/professors.json";
import type {
  AppUser,
  AttachmentFile,
  CampaignConfig,
  CountryMetric,
  MailLog,
  OutreachStats,
  Professor,
} from "./types";

let cachedClient: SupabaseClient | null = null;

export function extractErrorMessage(err: unknown, fallback = "Database error"): string {
  if (err instanceof Error) return err.message;
  if (err && typeof err === "object" && "message" in err && typeof (err as { message?: unknown }).message === "string") {
    return (err as { message: string }).message;
  }
  try {
    return JSON.stringify(err);
  } catch {
    return fallback;
  }
}

export function isSupabaseConfigured(): boolean {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export function getSupabase(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (!cachedClient) {
    const cleanUrl = process.env.SUPABASE_URL!.replace(/\/rest\/v1\/?$/i, "").replace(/\/+$/, "");
    cachedClient = createClient(cleanUrl, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
      auth: { persistSession: false },
    });
  }
  return cachedClient;
}

export function getDefaultCampaign(): CampaignConfig {
  return {
    id: 1,
    target_country: "China",
    target_count: 36,
    research_field: "AI, Computer Vision, Autonomous Robotics & Medical Imaging",
    degree_program: "Master's — CSC Scholarship",
    intake_term: "Fall 2027",
    email_tone: "Formal & Academic / Respectful & Focused (Recommended)",
    professor_type: "New / Early-Career Professor (Active hiring, new labs)",
    targeting_notes: "",
    sender_name: process.env.SENDER_NAME || "Farhan Murtaza",
    sender_email: process.env.GMAIL_USER || "farhanmurtazaofficial@gmail.com",
    sender_phone: process.env.SENDER_PHONE || "+92-349-0410754",
    notify_same_email: false,
    notify_email: process.env.NOTIFY_EMAIL || "farhanmurtaza54@gmail.com",
    test_mode: true,
    test_email: process.env.NOTIFY_EMAIL || process.env.GMAIL_USER || "farhanmurtaza54@gmail.com",
    cv_filename: null,
    cv_drive_url: process.env.CV_LINK_URL || null,
    cv_base64: null,
    daily_send_limit: Number(process.env.DAILY_SEND_LIMIT || 6),
    followup_after_days: Number(process.env.FOLLOWUP_AFTER_DAYS || 6),
    max_followups: Number(process.env.MAX_FOLLOWUPS || 1),
    setup_completed: false,
  };
}

export async function getCampaign(): Promise<CampaignConfig> {
  const sb = getSupabase();
  if (!sb) return getDefaultCampaign();
  const { data, error } = await sb.from("campaigns").select("*").eq("id", 1).maybeSingle();
  if (error || !data) return getDefaultCampaign();
  return { ...getDefaultCampaign(), ...(data as Partial<CampaignConfig>) };
}

export async function saveCampaign(patch: Partial<CampaignConfig>): Promise<CampaignConfig> {
  const sb = getSupabase();
  if (!sb) throw new Error("Supabase is not configured. Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY on Vercel.");
  const current = await getCampaign();
  const { has_cv_pdf: _ignore, ...safeCurrent } = current;
  const { has_cv_pdf: _ignore2, ...safePatch } = patch;
  const merged = {
    ...safeCurrent,
    ...safePatch,
    id: 1,
    notify_email:
      (safePatch.notify_same_email ?? safeCurrent.notify_same_email)
        ? (safePatch.sender_email ?? safeCurrent.sender_email)
        : (safePatch.notify_email ?? safeCurrent.notify_email),
    updated_at: new Date().toISOString(),
  };
  const { data, error } = await sb.from("campaigns").upsert(merged, { onConflict: "id" }).select().single();
  if (error) throw new Error(error.message);
  return data as CampaignConfig;
}

export function getSeedProfessors(): Professor[] {
  return (seedData as Professor[]).map((p) => ({
    ...p,
    country: p.country || "China",
    attachments: Array.isArray(p.attachments) ? p.attachments : [],
    scheduled_at: p.scheduled_at || null,
  }));
}

export async function listProfessors(): Promise<{ professors: Professor[]; mode: "supabase" | "demo" }> {
  const sb = getSupabase();
  if (!sb) return { professors: getSeedProfessors(), mode: "demo" };
  const { data, error } = await sb.from("professors").select("*").order("id", { ascending: true });
  if (error) throw new Error(error.message);
  const normalized = (data || []).map((p) => ({
    ...(p as Professor),
    country: (p as Professor).country || "China",
    attachments: Array.isArray((p as Professor).attachments) ? ((p as Professor).attachments as AttachmentFile[]) : [],
    scheduled_at: (p as Professor).scheduled_at || null,
  }));
  return { professors: normalized, mode: "supabase" };
}

export async function seedDatabase(): Promise<number> {
  const sb = getSupabase();
  if (!sb) throw new Error("Supabase is not configured.");
  const rows = getSeedProfessors().map((p) => ({
    ...p,
    updated_at: new Date().toISOString(),
  }));
  const { error } = await sb.from("professors").upsert(rows, { onConflict: "id", ignoreDuplicates: true });
  if (error) throw new Error(error.message);
  await addLog({
    professor_id: null,
    action: "seed_db",
    summary: `Synced ${rows.length} pre-verified China CSC professors into Supabase.`,
    status: "ok",
  });
  return rows.length;
}

export async function insertProfessors(newRows: Omit<Professor, "id">[], replaceAll = false): Promise<number> {
  const sb = getSupabase();
  if (!sb) throw new Error("Supabase is not configured.");
  if (replaceAll) {
    await sb.from("professors").delete().neq("id", -1);
  }
  const { data: existing, error: exErr } = await sb.from("professors").select("id, email").order("id", { ascending: false });
  if (exErr) throw new Error(exErr.message);

  let nextId = existing && existing.length > 0 ? existing[0].id + 1 : 1;
  const seenEmails = new Set((existing || []).map((r: { email: string }) => (r.email || "").toLowerCase()));

  const toInsert = newRows
    .filter((r) => r.email && !seenEmails.has(r.email.toLowerCase()))
    .map((r) => {
      seenEmails.add(r.email.toLowerCase());
      return {
        ...r,
        id: nextId++,
        country: r.country || "China",
        attachments: Array.isArray(r.attachments) ? r.attachments : [],
        scheduled_at: r.scheduled_at || null,
        updated_at: new Date().toISOString(),
      };
    });

  if (toInsert.length === 0) return 0;
  const { error } = await sb.from("professors").insert(toInsert);
  if (error) throw new Error(error.message);
  return toInsert.length;
}

export async function updateProfessor(id: number, patch: Partial<Professor>): Promise<Professor> {
  const sb = getSupabase();
  if (!sb) throw new Error("Supabase is not configured.");
  const { data, error } = await sb
    .from("professors")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data as Professor;
}

export async function addLog(entry: MailLog): Promise<void> {
  const sb = getSupabase();
  if (!sb) return;
  await sb.from("mail_logs").insert({
    professor_id: entry.professor_id,
    action: entry.action,
    summary: entry.summary,
    status: entry.status,
  });
}

export async function listLogs(limit = 40): Promise<MailLog[]> {
  const sb = getSupabase();
  if (!sb) return [];
  const { data, error } = await sb
    .from("mail_logs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) return [];
  return (data || []) as MailLog[];
}

export async function findUserByIdentifier(identifier: string): Promise<AppUser | null> {
  const sb = getSupabase();
  if (!sb) return null;
  const clean = identifier.trim().toLowerCase();
  const { data, error } = await sb
    .from("app_users")
    .select("*")
    .or(`username.ilike.${clean},email.ilike.${clean}`)
    .maybeSingle();
  if (error || !data) return null;
  return data as AppUser;
}

export async function findUserById(id: number): Promise<AppUser | null> {
  const sb = getSupabase();
  if (!sb) return null;
  const { data, error } = await sb.from("app_users").select("*").eq("id", id).maybeSingle();
  if (error || !data) return null;
  return data as AppUser;
}

export async function createUser(user: Omit<AppUser, "id" | "created_at" | "approved_at">): Promise<AppUser> {
  const sb = getSupabase();
  if (!sb) throw new Error("Supabase is not configured.");
  const { data, error } = await sb
    .from("app_users")
    .insert({
      username: user.username.trim().toLowerCase(),
      email: user.email.trim().toLowerCase(),
      password_hash: user.password_hash,
      role: user.role,
      status: user.status,
    })
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data as AppUser;
}

export async function updateUserStatus(id: number, status: "approved" | "rejected"): Promise<AppUser> {
  const sb = getSupabase();
  if (!sb) throw new Error("Supabase is not configured.");
  const { data, error } = await sb
    .from("app_users")
    .update({
      status,
      approved_at: status === "approved" ? new Date().toISOString() : null,
    })
    .eq("id", id)
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data as AppUser;
}

export function computeStats(professors: Professor[]): OutreachStats {
  const sentStatuses = new Set(["sent", "followup_sent", "replied", "interview", "accepted"]);
  const repliedStatuses = new Set(["replied", "interview", "accepted"]);
  const scheduled = professors.filter((p) => p.status === "scheduled").length;
  const sent_total = professors.filter((p) => sentStatuses.has(p.status)).length;

  return {
    total: professors.length,
    pending: Math.max(0, professors.filter((p) => p.status === "pending").length),
    draft: professors.filter((p) => p.status === "draft").length,
    scheduled,
    sent_total,
    awaiting_reply: professors.filter((p) => p.status === "sent" || p.status === "followup_sent").length,
    replied: professors.filter((p) => repliedStatuses.has(p.status)).length,
    followups_sent: professors.reduce((sum, p) => sum + (p.followup_count || 0), 0),
    interview: professors.filter((p) => p.status === "interview").length,
    accepted: professors.filter((p) => p.status === "accepted").length,
    use_online_form: professors.filter((p) => p.status === "use_online_form").length,
    skipped: professors.filter((p) => p.status === "skipped").length,
  };
}

export function computeCountryBreakdown(professors: Professor[]): CountryMetric[] {
  const sentStatuses = new Set(["sent", "followup_sent", "replied", "interview", "accepted"]);
  const map = new Map<string, CountryMetric>();
  for (const p of professors) {
    const c = p.country || "China";
    if (!map.has(c)) {
      map.set(c, { country: c, total: 0, pending: 0, scheduled: 0, sent: 0 });
    }
    const m = map.get(c)!;
    m.total += 1;
    if (p.status === "pending" || p.status === "draft") m.pending += 1;
    if (p.status === "scheduled") m.scheduled += 1;
    if (sentStatuses.has(p.status)) m.sent += 1;
  }
  return Array.from(map.values()).sort((a, b) => b.total - a.total);
}
