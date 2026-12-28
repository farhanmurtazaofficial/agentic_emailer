"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarClock,
  CheckCircle2,
  Database,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  FileUp,
  Globe2,
  Lock,
  LogOut,
  Mail,
  MessageSquareReply,
  Paperclip,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Trash2,
  UserPlus,
  Wand2,
  X,
} from "lucide-react";
import type {
  AttachmentFile,
  CampaignConfig,
  CountryMetric,
  MailLog,
  OutreachStats,
  Professor,
  ProfessorStatus,
} from "@/lib/types";

interface AuthUser {
  id: number;
  username: string;
  email: string;
  role: "admin" | "user";
}

const COUNTRIES = ["China", "Germany", "Switzerland", "Japan", "South Korea", "United Kingdom", "United States"];
const TARGET_COUNTS = [10, 20, 36, 50];
const DEGREES = ["Master's — CSC Scholarship", "Master's — Other Scholarship", "PhD — Fully Funded", "MS / PhD — Open"];
const INTAKES = ["Fall 2027", "Spring 2028", "Next Available Intake"];
const TONES = [
  "Formal & Academic / Respectful & Focused (Recommended)",
  "Concise & Direct (Research-First)",
  "Warm & Collaborative",
];
const PROF_TYPES = [
  "New / Early-Career Professor (Active hiring, new labs)",
  "Established Scholar (High citation, well-funded)",
  "Interdisciplinary Researcher",
];
const DAILY_LIMITS = [5, 6, 8, 10];
const FOLLOWUP_DAYS = [5, 6, 7, 10];

const STATUS_BADGE: Record<ProfessorStatus, { label: string; cls: string }> = {
  pending: { label: "Pending", cls: "bg-slate-100 text-slate-700" },
  draft: { label: "Draft", cls: "bg-amber-100 text-amber-800" },
  scheduled: { label: "Scheduled", cls: "bg-indigo-100 text-indigo-800" },
  sent: { label: "Sent", cls: "bg-blue-100 text-blue-800" },
  followup_sent: { label: "Follow-Up", cls: "bg-purple-100 text-purple-800" },
  replied: { label: "Replied", cls: "bg-emerald-100 text-emerald-800" },
  interview: { label: "Interview", cls: "bg-teal-100 text-teal-800" },
  accepted: { label: "Accepted", cls: "bg-green-100 text-green-900" },
  skipped: { label: "Skipped", cls: "bg-gray-200 text-gray-600" },
  use_online_form: { label: "Online Form", cls: "bg-rose-100 text-rose-800" },
};

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function HomePage() {
  const [view, setView] = useState<"wizard" | "dashboard">("wizard");
  const [wizardStep, setWizardStep] = useState(1);

  // Auth State
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [loginId, setLoginId] = useState("");
  const [loginPw, setLoginPw] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [regUser, setRegUser] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPw, setRegPw] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authMsg, setAuthMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Campaign State
  const [campaign, setCampaign] = useState<CampaignConfig>({
    target_country: "China",
    target_count: 36,
    research_field: "AI, Computer Vision, Autonomous Robotics & Medical Imaging",
    degree_program: "Master's — CSC Scholarship",
    intake_term: "Fall 2027",
    email_tone: TONES[0],
    professor_type: PROF_TYPES[0],
    targeting_notes: "",
    sender_name: "Farhan Murtaza",
    sender_email: "farhanmurtazaofficial@gmail.com",
    sender_phone: "+92-349-0410754",
    notify_same_email: false,
    notify_email: "farhanmurtaza54@gmail.com",
    test_mode: true,
    test_email: "farhanmurtaza54@gmail.com",
    cv_filename: null,
    cv_drive_url: "",
    cv_base64: null,
    daily_send_limit: 6,
    followup_after_days: 6,
    max_followups: 1,
    setup_completed: false,
  });
  const [customCountry, setCustomCountry] = useState("");
  const [geminiConfigured, setGeminiConfigured] = useState(false);
  const [supabaseConfigured, setSupabaseConfigured] = useState(false);

  // Dashboard Data
  const [professors, setProfessors] = useState<Professor[]>([]);
  const [stats, setStats] = useState<OutreachStats | null>(null);
  const [countries, setCountries] = useState<CountryMetric[]>([]);
  const [logs, setLogs] = useState<MailLog[]>([]);
  const [tab, setTab] = useState<"professors" | "logs">("professors");
  const [search, setSearch] = useState("");
  const [countryFilter, setCountryFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [page, setPage] = useState(1);
  const rowsPerPage = 10;

  // Busy & Toast
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: "ok" | "err"; msg: string } | null>(null);

  // Edit / Attachment / Schedule Modal
  const [editing, setEditing] = useState<Professor | null>(null);
  const [editSubject, setEditSubject] = useState("");
  const [editBody, setEditBody] = useState("");
  const [editAttachments, setEditAttachments] = useState<AttachmentFile[]>([]);
  const [editSchedule, setEditSchedule] = useState("");

  const notify = (type: "ok" | "err", msg: string) => {
    setToast({ type, msg });
    if (type === "ok") {
      setTimeout(() => setToast(null), 6000);
    }
  };

  const loadAll = useCallback(async () => {
    try {
      const [meRes, cRes, pRes] = await Promise.all([
        fetch("/api/auth/me", { cache: "no-store" }),
        fetch("/api/campaign", { cache: "no-store" }),
        fetch("/api/professors", { cache: "no-store" }),
      ]);
      const meData = await meRes.json();
      if (meRes.ok && meData.authenticated) setUser(meData.user);
      else setUser(null);

      const cData = await cRes.json();
      if (cRes.ok && cData.campaign) {
        setCampaign((prev) => ({ ...prev, ...cData.campaign }));
        setGeminiConfigured(Boolean(cData.geminiConfigured));
        setSupabaseConfigured(Boolean(cData.supabaseConfigured));
      }

      const pData = await pRes.json();
      if (pRes.ok) {
        setProfessors(pData.professors || []);
        setStats(pData.stats || null);
        setCountries(pData.countries || []);
        setLogs(pData.logs || []);
      }
    } catch (err) {
      notify("err", err instanceof Error ? err.message : "Failed to load data");
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const openDashboardWithAuth = () => {
    if (user) {
      setView("dashboard");
    } else {
      setAuthMsg(null);
      setAuthMode("login");
      setAuthModalOpen(true);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setAuthMsg(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: loginId, password: loginPw }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Login failed");
      setUser(data.user);
      setAuthModalOpen(false);
      setLoginPw("");
      setView("dashboard");
      await loadAll();
      notify("ok", `Welcome back, ${data.user.username}!`);
    } catch (err) {
      setAuthMsg({ type: "err", text: err instanceof Error ? err.message : "Login error" });
    } finally {
      setAuthBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setAuthMsg(null);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: regUser, email: regEmail, password: regPw }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Registration failed");
      setAuthMsg({ type: "ok", text: data.message });
      setRegUser("");
      setRegEmail("");
      setRegPw("");
    } catch (err) {
      setAuthMsg({ type: "err", text: err instanceof Error ? err.message : "Registration error" });
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    setView("wizard");
    notify("ok", "Logged out safely.");
  };

  const handleCvUpload = (file: File | null) => {
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      notify("err", "Keep CV file under 3 MB (or paste a Google Drive link below).");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setCampaign((prev) => ({
        ...prev,
        cv_filename: file.name,
        cv_base64: String(reader.result || ""),
      }));
      notify("ok", `CV attached: ${file.name}`);
    };
    reader.readAsDataURL(file);
  };

  const handleMultiAttach = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    Array.from(files).forEach((file) => {
      if (file.size > 2.5 * 1024 * 1024) {
        notify("err", `${file.name} is over 2.5 MB. Keep individual files small for Gmail/Vercel limits.`);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        setEditAttachments((prev) => [
          ...prev,
          {
            name: file.name,
            mimeType: file.type || "application/octet-stream",
            size: file.size,
            base64: String(reader.result || ""),
          },
        ]);
      };
      reader.readAsDataURL(file);
    });
  };

  const launchFromWizard = async (mode: "seed_china" | "ai_discover" | "save_only") => {
    const finalCountry = customCountry.trim() || campaign.target_country;
    const payload = { ...campaign, target_country: finalCountry };
    setBusyAction(mode);
    try {
      const saveRes = await fetch("/api/campaign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const saveJson = await saveRes.json();
      if (!saveRes.ok) throw new Error(saveJson.error || "Failed to save campaign");

      if (mode === "seed_china") {
        const sRes = await fetch("/api/actions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "seed_db" }),
        });
        const sJson = await sRes.json();
        if (!sRes.ok) throw new Error(sJson.error || "Seed failed");
        notify("ok", "Campaign saved & 36 verified China CSC professors loaded!");
      } else if (mode === "ai_discover") {
        const dRes = await fetch("/api/discover", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            target_country: finalCountry,
            research_field: payload.research_field,
            degree_program: payload.degree_program,
            intake_term: payload.intake_term,
            email_tone: payload.email_tone,
            professor_type: payload.professor_type,
            targeting_notes: payload.targeting_notes,
            count: Math.min(payload.target_count, 4),
            cv_base64: payload.cv_base64,
          }),
        });
        const dJson = await dRes.json();
        if (!dRes.ok) throw new Error(dJson.error || "AI discovery failed");
        notify("ok", `AI added ${dJson.inserted} professors for ${finalCountry}! Log in to review.`);
      } else {
        notify("ok", "Campaign settings saved!");
      }

      await loadAll();
      openDashboardWithAuth();
    } catch (err) {
      notify("err", err instanceof Error ? err.message : "Launch failed");
    } finally {
      setBusyAction(null);
    }
  };

  const toggleTestMode = async () => {
    const nextMode = !campaign.test_mode;
    setBusyAction("toggle_test");
    try {
      const res = await fetch("/api/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "toggle_test_mode", test_mode: nextMode }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Toggle failed");
      setCampaign((p) => ({ ...p, test_mode: nextMode }));
      notify(
        "ok",
        nextMode
          ? `TEST MODE ON — All sends route ONLY to ${campaign.test_email}`
          : "TEST MODE OFF (LIVE) — Emails will go to professors' Official Email IDs"
      );
    } catch (err) {
      notify("err", err instanceof Error ? err.message : "Toggle error");
    } finally {
      setBusyAction(null);
    }
  };

  const runAction = async (action: string, extra?: Record<string, unknown>) => {
    setBusyAction(action);
    try {
      if (action === "ai_discover") {
        const res = await fetch("/api/discover", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ count: 4 }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "AI discover failed");
        notify("ok", `AI added ${data.inserted} new professor(s)! Review before sending.`);
        await loadAll();
        return;
      }

      const res = await fetch("/api/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...extra }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Action failed");

      if (action === "auto_schedule") {
        notify("ok", `Auto-scheduled ${data.count} professor(s) with timezone-matched slots!`);
        setSelectedIds([]);
      } else if (action === "send_one") {
        notify("ok", `${data.testMode ? "[TEST] " : ""}Email sent to ${data.sentTo}`);
        setEditing(null);
      } else if (action === "save_draft") {
        notify("ok", "Draft saved!");
        setEditing(null);
      } else if (action === "schedule_one") {
        notify("ok", "Email scheduled!");
        setEditing(null);
      } else if (action === "send_batch") {
        notify("ok", `${data.testMode ? "[TEST] " : ""}Dispatched ${data.count} email(s).`);
      } else if (action === "check_replies") {
        notify("ok", `Reply check done: ${data.replies.length} new reply(ies).`);
      } else if (action === "send_followups") {
        notify("ok", `Follow-ups dispatched: ${data.count}.`);
      } else if (action === "full_cycle") {
        notify("ok", `Full cycle done — Dispatched: ${data.dispatched}, Replies: ${data.replies}.`);
      } else if (action === "send_summary") {
        notify("ok", data.simulated ? "SMTP not set — summary simulated." : "Report emailed!");
      }
      await loadAll();
    } catch (err) {
      notify("err", err instanceof Error ? err.message : "Action failed");
    } finally {
      setBusyAction(null);
    }
  };

  const openEditor = (p: Professor, focusSchedule = false) => {
    setEditing(p);
    setEditSubject(p.subject);
    setEditBody(p.body);
    setEditAttachments(Array.isArray(p.attachments) ? p.attachments : []);
    if (p.scheduled_at) {
      setEditSchedule(new Date(p.scheduled_at).toISOString().slice(0, 16));
    } else if (focusSchedule) {
      const t = new Date(Date.now() + 2 * 60 * 60 * 1000);
      setEditSchedule(t.toISOString().slice(0, 16));
    } else {
      setEditSchedule("");
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return professors.filter((p) => {
      if (countryFilter !== "ALL" && (p.country || "China") !== countryFilter) return false;
      if (statusFilter !== "ALL" && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.university.toLowerCase().includes(q) ||
        (p.country || "").toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q) ||
        p.paper.toLowerCase().includes(q)
      );
    });
  }, [professors, search, countryFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / rowsPerPage));
  const pagedRows = filtered.slice((page - 1) * rowsPerPage, page * rowsPerPage);

  const toggleSelectAll = () => {
    const pageIds = pagedRows.map((r) => r.id);
    const allSelected = pageIds.every((id) => selectedIds.includes(id));
    if (allSelected) setSelectedIds((prev) => prev.filter((id) => !pageIds.includes(id)));
    else setSelectedIds((prev) => Array.from(new Set([...prev, ...pageIds])));
  };

  return (
    <div className="min-h-screen bg-slate-50">
      {/* ─── TOP HEADER ─── */}
      <header className="bg-navy text-white shadow-sm sticky top-0 z-30">
        <div className="mx-auto max-w-[1440px] px-4 py-3.5 sm:px-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-sky-500/25 border border-sky-300/40 flex items-center justify-center">
              <Globe2 className="h-5 w-5 text-sky-200" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight">Agentic Academic Outreach Tool</h1>
              <p className="text-xs text-slate-300">
                {campaign.target_country} · Target: {campaign.target_count} · {campaign.degree_program} ({campaign.intake_term})
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {view === "dashboard" && user && (
              <button
                onClick={toggleTestMode}
                disabled={busyAction === "toggle_test"}
                title={
                  campaign.test_mode
                    ? `Test Mode ON — Sends only to ${campaign.test_email}`
                    : "Test Mode OFF — Sends directly to professors"
                }
                className={`flex items-center gap-2.5 rounded-full pl-1.5 pr-3.5 py-1 text-xs font-bold border transition ${
                  campaign.test_mode
                    ? "bg-emerald-50 border-emerald-300 text-emerald-900"
                    : "bg-rose-50 border-rose-300 text-rose-900"
                }`}
              >
                <span
                  className={`h-6 w-6 rounded-full flex items-center justify-center text-[10px] font-bold text-white shadow-sm transition-all ${
                    campaign.test_mode ? "bg-emerald-600 translate-x-0.5" : "bg-rose-600"
                  }`}
                >
                  {campaign.test_mode ? "ON" : ""}
                </span>
                <span>{campaign.test_mode ? "TEST MODE: ON" : "TEST MODE: OFF"}</span>
              </button>
            )}

            {view === "wizard" ? (
              <button
                onClick={openDashboardWithAuth}
                className="flex items-center gap-1.5 rounded-lg bg-white/15 hover:bg-white/25 border border-white/25 px-3.5 py-1.5 text-xs font-semibold"
              >
                <Lock className="h-3.5 w-3.5" />
                Go to Dashboard
              </button>
            ) : (
              <button
                onClick={() => {
                  setView("wizard");
                  setWizardStep(1);
                }}
                className="flex items-center gap-1.5 rounded-lg bg-white/15 hover:bg-white/25 border border-white/25 px-3.5 py-1.5 text-xs font-semibold"
              >
                <Wand2 className="h-3.5 w-3.5" />
                Open Setup Wizard
              </button>
            )}

            {user && (
              <button
                onClick={handleLogout}
                className="flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/20 px-2.5 py-1.5 text-xs"
                title={`Logged in as ${user.username}`}
              >
                <LogOut className="h-3.5 w-3.5" />
                {user.username}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* ─── TOAST BANNER ─── */}
      {toast && (
        <div className="mx-auto max-w-[1440px] px-4 pt-3">
          <div
            className={`flex items-center justify-between gap-3 rounded-lg px-4 py-2.5 text-sm font-medium border ${
              toast.type === "ok"
                ? "bg-emerald-50 text-emerald-900 border-emerald-200"
                : "bg-rose-50 text-rose-900 border-rose-200"
            }`}
          >
            <span className="break-all">{toast.msg}</span>
            <button onClick={() => setToast(null)} className="shrink-0 p-0.5 rounded hover:bg-black/5">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════
          VIEW 1: 4-STEP SETUP WIZARD
         ════════════════════════════════════════════════════════════════ */}
      {view === "wizard" && (
        <main className="mx-auto max-w-3xl px-4 py-8">
          <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-6 sm:p-8 space-y-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-lg font-bold text-navy">Campaign Setup Wizard</h2>
                <p className="text-xs text-slate-500">Step {wizardStep} of 4 — Configure outreach, CV & Test Mode email</p>
              </div>
              <div className="flex gap-1.5">
                {[1, 2, 3, 4].map((s) => (
                  <button
                    key={s}
                    onClick={() => setWizardStep(s)}
                    className={`h-2.5 w-9 rounded-full transition ${wizardStep >= s ? "bg-navy" : "bg-slate-200"}`}
                  />
                ))}
              </div>
            </div>

            {wizardStep === 1 && (
              <div className="space-y-6">
                <div>
                  <label className="block text-sm font-semibold text-navy mb-2.5">1. Target Country</label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {COUNTRIES.map((c) => (
                      <label
                        key={c}
                        className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-sm cursor-pointer ${
                          !customCountry && campaign.target_country === c
                            ? "border-navy bg-sky-50 text-navy font-semibold"
                            : "border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        <input
                          type="radio"
                          name="country"
                          checked={!customCountry && campaign.target_country === c}
                          onChange={() => {
                            setCustomCountry("");
                            setCampaign((p) => ({ ...p, target_country: c }));
                          }}
                          className="accent-navy"
                        />
                        {c}
                      </label>
                    ))}
                  </div>
                  <input
                    value={customCountry}
                    onChange={(e) => setCustomCountry(e.target.value)}
                    placeholder="Or type another country (e.g., Sweden, Italy, Australia)..."
                    className="mt-2.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-navy"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-navy mb-2.5">2. Professor Target Count</label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {TARGET_COUNTS.map((n) => (
                      <label
                        key={n}
                        className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm cursor-pointer ${
                          campaign.target_count === n ? "border-navy bg-sky-50 text-navy font-semibold" : "border-slate-200"
                        }`}
                      >
                        <input
                          type="radio"
                          name="target_count"
                          checked={campaign.target_count === n}
                          onChange={() => setCampaign((p) => ({ ...p, target_count: n }))}
                          className="accent-navy"
                        />
                        {n} profs
                      </label>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-navy mb-2.5">3. Target Intake</label>
                  <div className="grid sm:grid-cols-3 gap-2.5">
                    {INTAKES.map((it) => (
                      <label
                        key={it}
                        className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-sm cursor-pointer ${
                          campaign.intake_term === it ? "border-navy bg-sky-50 text-navy font-semibold" : "border-slate-200"
                        }`}
                      >
                        <input
                          type="radio"
                          name="intake"
                          checked={campaign.intake_term === it}
                          onChange={() => setCampaign((p) => ({ ...p, intake_term: it }))}
                          className="accent-navy"
                        />
                        {it}
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {wizardStep === 2 && (
              <div className="space-y-6">
                <div>
                  <label className="block text-sm font-semibold text-navy mb-2.5">4. Degree & Scholarship</label>
                  <div className="grid sm:grid-cols-2 gap-2.5">
                    {DEGREES.map((d) => (
                      <label
                        key={d}
                        className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-sm cursor-pointer ${
                          campaign.degree_program === d ? "border-navy bg-sky-50 text-navy font-semibold" : "border-slate-200"
                        }`}
                      >
                        <input
                          type="radio"
                          name="degree"
                          checked={campaign.degree_program === d}
                          onChange={() => setCampaign((p) => ({ ...p, degree_program: d }))}
                          className="accent-navy"
                        />
                        {d}
                      </label>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-navy mb-2">5. Research Field & Keywords</label>
                  <textarea
                    rows={2}
                    value={campaign.research_field}
                    onChange={(e) => setCampaign((p) => ({ ...p, research_field: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-navy"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-navy mb-2.5">6. Target Professor Type</label>
                  <div className="space-y-2">
                    {PROF_TYPES.map((pt) => (
                      <label
                        key={pt}
                        className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm cursor-pointer ${
                          campaign.professor_type === pt ? "border-navy bg-sky-50 text-navy font-semibold" : "border-slate-200"
                        }`}
                      >
                        <input
                          type="radio"
                          name="prof_type"
                          checked={campaign.professor_type === pt}
                          onChange={() => setCampaign((p) => ({ ...p, professor_type: pt }))}
                          className="accent-navy"
                        />
                        {pt}
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {wizardStep === 3 && (
              <div className="space-y-5">
                <div>
                  <label className="block text-sm font-semibold text-navy mb-1.5">7. Email Tone & Format</label>
                  <select
                    value={campaign.email_tone}
                    onChange={(e) => setCampaign((p) => ({ ...p, email_tone: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    {TONES.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-navy mb-1.5">8. Additional Targeting Notes (optional)</label>
                  <textarea
                    rows={2}
                    value={campaign.targeting_notes}
                    onChange={(e) => setCampaign((p) => ({ ...p, targeting_notes: e.target.value }))}
                    placeholder="Specific labs, topics, or scholarship notes..."
                    className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold text-navy mb-1.5">9. Default CV Upload (PDF / DOCX) & Drive Link</label>
                  <label className="flex items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-4 cursor-pointer hover:border-navy">
                    <FileUp className="h-5 w-5 text-slate-500" />
                    <span className="text-sm font-medium text-slate-700">
                      {campaign.cv_filename ? `Uploaded: ${campaign.cv_filename}` : "Click to upload CV (PDF/DOCX, max 3 MB)"}
                    </span>
                    <input type="file" accept=".pdf,.doc,.docx" className="hidden" onChange={(e) => handleCvUpload(e.target.files?.[0] || null)} />
                  </label>
                  <input
                    value={campaign.cv_drive_url || ""}
                    onChange={(e) => setCampaign((p) => ({ ...p, cv_drive_url: e.target.value }))}
                    placeholder="Optional: Google Drive CV link"
                    className="mt-2 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm"
                  />
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Your Name</label>
                    <input
                      value={campaign.sender_name}
                      onChange={(e) => setCampaign((p) => ({ ...p, sender_name: e.target.value }))}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Phone</label>
                    <input
                      value={campaign.sender_phone}
                      onChange={(e) => setCampaign((p) => ({ ...p, sender_phone: e.target.value }))}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Sending Gmail Address</label>
                    <input
                      type="email"
                      value={campaign.sender_email}
                      onChange={(e) => setCampaign((p) => ({ ...p, sender_email: e.target.value }))}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-emerald-800 mb-1">Test Mode Destination Email (when Switch ON)</label>
                    <input
                      type="email"
                      value={campaign.test_email}
                      onChange={(e) => setCampaign((p) => ({ ...p, test_email: e.target.value }))}
                      placeholder="your-test-inbox@gmail.com"
                      className="w-full rounded-lg border border-emerald-300 bg-emerald-50/40 px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Daily Notification Report Email</label>
                  <div className="flex flex-wrap items-center gap-4 mb-2 text-xs">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        checked={campaign.notify_same_email}
                        onChange={() => setCampaign((p) => ({ ...p, notify_same_email: true, notify_email: p.sender_email }))}
                        className="accent-navy"
                      />
                      Same sending email
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        checked={!campaign.notify_same_email}
                        onChange={() => setCampaign((p) => ({ ...p, notify_same_email: false }))}
                        className="accent-navy"
                      />
                      Different notification email
                    </label>
                  </div>
                  {!campaign.notify_same_email && (
                    <input
                      type="email"
                      value={campaign.notify_email}
                      onChange={(e) => setCampaign((p) => ({ ...p, notify_email: e.target.value }))}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  )}
                </div>
              </div>
            )}

            {wizardStep === 4 && (
              <div className="space-y-6">
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-semibold text-navy mb-2">10. Emails per day</label>
                    <div className="grid grid-cols-4 gap-2">
                      {DAILY_LIMITS.map((n) => (
                        <label
                          key={n}
                          className={`flex items-center justify-center rounded-xl border py-2 text-xs cursor-pointer ${
                            campaign.daily_send_limit === n ? "border-navy bg-sky-50 text-navy font-semibold" : "border-slate-200"
                          }`}
                        >
                          <input
                            type="radio"
                            checked={campaign.daily_send_limit === n}
                            onChange={() => setCampaign((p) => ({ ...p, daily_send_limit: n }))}
                            className="sr-only"
                          />
                          {n}/day
                        </label>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-navy mb-2">11. Follow-up after</label>
                    <div className="grid grid-cols-4 gap-2">
                      {FOLLOWUP_DAYS.map((d) => (
                        <label
                          key={d}
                          className={`flex items-center justify-center rounded-xl border py-2 text-xs cursor-pointer ${
                            campaign.followup_after_days === d ? "border-navy bg-sky-50 text-navy font-semibold" : "border-slate-200"
                          }`}
                        >
                          <input
                            type="radio"
                            checked={campaign.followup_after_days === d}
                            onChange={() => setCampaign((p) => ({ ...p, followup_after_days: d }))}
                            className="sr-only"
                          />
                          {d}d
                        </label>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs text-slate-700 space-y-1.5">
                  <div className="font-bold text-navy text-sm mb-1">Review Campaign</div>
                  <div><b>Country:</b> {customCountry.trim() || campaign.target_country} | <b>Target:</b> {campaign.target_count} professors</div>
                  <div><b>Program:</b> {campaign.degree_program} ({campaign.intake_term})</div>
                  <div><b>Tone:</b> {campaign.email_tone}</div>
                  <div><b>Professor Type:</b> {campaign.professor_type}</div>
                  <div><b>Test Email:</b> {campaign.test_email} (Switch starts ON for safety)</div>
                  <div><b>Supabase:</b> {supabaseConfigured ? "Connected" : "Add env vars on Vercel"} | <b>Gemini AI:</b> {geminiConfigured ? "Connected" : "Add GEMINI_API_KEY"}</div>
                </div>

                <div className="grid sm:grid-cols-2 gap-3">
                  <button
                    disabled={Boolean(busyAction) || !geminiConfigured}
                    onClick={() => launchFromWizard("ai_discover")}
                    className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white py-3 text-sm font-semibold"
                  >
                    <Sparkles className="h-4 w-4" />
                    {busyAction === "ai_discover" ? "AI Discovering..." : "Save & AI Find Professors"}
                  </button>
                  <button
                    disabled={Boolean(busyAction)}
                    onClick={() => launchFromWizard("seed_china")}
                    className="flex items-center justify-center gap-2 rounded-xl bg-navy hover:bg-navy-light disabled:opacity-50 text-white py-3 text-sm font-semibold"
                  >
                    <Database className="h-4 w-4" />
                    {busyAction === "seed_china" ? "Loading..." : "Save & Load 36 Verified China"}
                  </button>
                </div>
                <button
                  disabled={Boolean(busyAction)}
                  onClick={() => launchFromWizard("save_only")}
                  className="w-full rounded-xl border border-slate-300 bg-white hover:bg-slate-50 py-2.5 text-sm font-medium text-slate-700"
                >
                  Save Settings Only & Open Dashboard
                </button>
              </div>
            )}

            <div className="flex items-center justify-between pt-3 border-t border-slate-100">
              <button
                onClick={() => setWizardStep((s) => Math.max(1, s - 1))}
                disabled={wizardStep === 1}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium disabled:opacity-40"
              >
                Back
              </button>
              {wizardStep < 4 && (
                <button
                  onClick={() => setWizardStep((s) => Math.min(4, s + 1))}
                  className="rounded-lg bg-navy text-white px-5 py-2 text-sm font-semibold hover:bg-navy-light"
                >
                  Next Step →
                </button>
              )}
            </div>
          </div>
        </main>
      )}

      {/* ════════════════════════════════════════════════════════════════
          VIEW 2: PROTECTED DASHBOARD
         ════════════════════════════════════════════════════════════════ */}
      {view === "dashboard" && (
        <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 space-y-5">
          {/* KPI Row */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: "Total Professors", val: stats?.total ?? 0, sub: "Unique Email DB", icon: Mail, cls: "text-navy" },
              { label: "Pending", val: stats?.pending ?? 0, sub: `${stats?.draft ?? 0} Drafts`, icon: FileText, cls: "text-slate-800" },
              { label: "Scheduled", val: stats?.scheduled ?? 0, sub: "Auto-dispatch ready", icon: CalendarClock, cls: "text-indigo-700" },
              { label: "Sent", val: stats?.sent_total ?? 0, sub: "Delivered", icon: Send, cls: "text-blue-700" },
              { label: "Replies", val: stats?.replied ?? 0, sub: "Inbox detected", icon: MessageSquareReply, cls: "text-emerald-700" },
              { label: "Follow-Ups", val: stats?.followups_sent ?? 0, sub: `${stats?.accepted ?? 0} Accepted`, icon: CheckCircle2, cls: "text-purple-700" },
            ].map((k) => {
              const Icon = k.icon;
              return (
                <div key={k.label} className="rounded-xl bg-white border border-slate-200 p-4 shadow-sm">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>{k.label}</span>
                    <Icon className="h-4 w-4 text-slate-400" />
                  </div>
                  <div className={`text-2xl font-bold mt-1 ${k.cls}`}>{k.val}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">{k.sub}</div>
                </div>
              );
            })}
          </div>

          {/* Action Toolbar */}
          <div className="rounded-xl bg-white border border-slate-200 p-3.5 shadow-sm flex flex-wrap items-center gap-2">
            <button
              disabled={Boolean(busyAction)}
              onClick={() => runAction("full_cycle")}
              className="flex items-center gap-1.5 rounded-lg bg-navy hover:bg-navy-light text-white px-3.5 py-2 text-xs font-semibold disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Run Full Cycle
            </button>
            <button
              disabled={Boolean(busyAction)}
              onClick={() => runAction("send_batch")}
              className="flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white px-3.5 py-2 text-xs font-semibold disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              Send Next Batch ({campaign.daily_send_limit})
            </button>
            <button
              disabled={Boolean(busyAction)}
              onClick={() => runAction("auto_schedule", selectedIds.length ? { professorIds: selectedIds } : undefined)}
              className="flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-2 text-xs font-semibold disabled:opacity-50"
            >
              <CalendarClock className="h-3.5 w-3.5" />
              {selectedIds.length ? `Agentic Auto-Schedule (${selectedIds.length})` : "Agentic Auto-Schedule (All)"}
            </button>
            <button
              disabled={Boolean(busyAction)}
              onClick={() => runAction("check_replies")}
              className="flex items-center gap-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white px-3 py-2 text-xs font-semibold disabled:opacity-50"
            >
              <MessageSquareReply className="h-3.5 w-3.5" />
              Check Replies
            </button>
            <button
              disabled={Boolean(busyAction)}
              onClick={() => runAction("send_followups")}
              className="flex items-center gap-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white px-3 py-2 text-xs font-semibold disabled:opacity-50"
            >
              Follow-Ups
            </button>
            <button
              disabled={Boolean(busyAction) || !geminiConfigured}
              onClick={() => runAction("ai_discover")}
              className="flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-2 text-xs font-semibold disabled:opacity-50"
            >
              <Wand2 className="h-3.5 w-3.5" />
              AI Find +4
            </button>
            <button
              disabled={Boolean(busyAction)}
              onClick={() => runAction("send_summary")}
              className="flex items-center gap-1.5 rounded-lg bg-slate-700 hover:bg-slate-800 text-white px-3 py-2 text-xs font-semibold disabled:opacity-50"
            >
              Email Report
            </button>
            <button
              onClick={loadAll}
              className="ml-auto flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          </div>

          {/* Country Breakdown Chips + Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 border-b border-slate-200">
              <button
                onClick={() => setTab("professors")}
                className={`px-3 py-2 text-sm font-semibold border-b-2 ${
                  tab === "professors" ? "border-navy text-navy" : "border-transparent text-slate-500"
                }`}
              >
                Professors ({professors.length})
              </button>
              <button
                onClick={() => setTab("logs")}
                className={`px-3 py-2 text-sm font-semibold border-b-2 ${
                  tab === "logs" ? "border-navy text-navy" : "border-transparent text-slate-500"
                }`}
              >
                Activity Logs ({logs.length})
              </button>
            </div>

            {countries.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="font-semibold text-slate-500 mr-1">Country Breakdown:</span>
                <button
                  onClick={() => { setCountryFilter("ALL"); setPage(1); }}
                  className={`rounded-full px-2.5 py-1 border ${
                    countryFilter === "ALL" ? "bg-navy text-white border-navy" : "bg-white text-slate-600 border-slate-200"
                  }`}
                >
                  All ({professors.length})
                </button>
                {countries.map((c) => (
                  <button
                    key={c.country}
                    onClick={() => { setCountryFilter(c.country); setPage(1); }}
                    className={`rounded-full px-2.5 py-1 border ${
                      countryFilter === c.country ? "bg-navy text-white border-navy" : "bg-white text-slate-600 border-slate-200"
                    }`}
                  >
                    {c.country}: {c.sent} Sent · {c.pending} Pend · {c.scheduled} Sched
                  </button>
                ))}
              </div>
            )}
          </div>

          {tab === "professors" && (
            <div className="space-y-3">
              {/* Filter Bar */}
              <div className="flex flex-wrap gap-2.5">
                <div className="relative flex-1 min-w-[240px]">
                  <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    value={search}
                    onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                    placeholder="Search professor, country, university, email, or paper..."
                    className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm outline-none focus:border-navy"
                  />
                </div>
                <select
                  value={statusFilter}
                  onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="ALL">All Statuses</option>
                  {Object.entries(STATUS_BADGE).map(([k, v]) => (
                    <option key={k} value={k}>{v.label}</option>
                  ))}
                </select>
              </div>

              {/* Exact Requested Data Table */}
              <div className="rounded-xl bg-white border border-slate-200 shadow-sm overflow-x-auto">
                <table className="w-full text-left text-xs min-w-[1180px]">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-600">
                    <tr>
                      <th className="p-3 w-10">
                        <input
                          type="checkbox"
                          checked={pagedRows.length > 0 && pagedRows.every((r) => selectedIds.includes(r.id))}
                          onChange={toggleSelectAll}
                          className="accent-navy"
                        />
                      </th>
                      <th className="p-3">Professor Name</th>
                      <th className="p-3">Country</th>
                      <th className="p-3">University</th>
                      <th className="p-3">Research Paper</th>
                      <th className="p-3">Official Email ID</th>
                      <th className="p-3">Subject Line</th>
                      <th className="p-3">Mail Content</th>
                      <th className="p-3">Attachments</th>
                      <th className="p-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pagedRows.map((p) => {
                      const badge = STATUS_BADGE[p.status] || STATUS_BADGE.pending;
                      const fileCount = Array.isArray(p.attachments) ? p.attachments.length : 0;
                      return (
                        <tr key={p.id} className="hover:bg-slate-50/80">
                          <td className="p-3">
                            <input
                              type="checkbox"
                              checked={selectedIds.includes(p.id)}
                              onChange={() =>
                                setSelectedIds((prev) =>
                                  prev.includes(p.id) ? prev.filter((id) => id !== p.id) : [...prev, p.id]
                                )
                              }
                              className="accent-navy"
                            />
                          </td>
                          <td className="p-3">
                            <div className="font-semibold text-navy">{p.name}</div>
                            <span className={`inline-block mt-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${badge.cls}`}>
                              {badge.label}
                            </span>
                            {p.scheduled_at && p.status === "scheduled" && (
                              <div className="text-[10px] text-indigo-700 mt-0.5">
                                {new Date(p.scheduled_at).toLocaleString()}
                              </div>
                            )}
                          </td>
                          <td className="p-3 text-slate-700 font-medium">{p.country || "China"}</td>
                          <td className="p-3 text-slate-700 max-w-[160px]">{p.university}</td>
                          <td className="p-3 max-w-[180px]">
                            <div className="line-clamp-2 text-slate-700">{p.paper || "—"}</div>
                            {p.paper_url && p.paper_url.startsWith("http") && (
                              <a
                                href={p.paper_url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-0.5 text-[10px] text-blue-600 hover:underline mt-0.5"
                              >
                                Open Paper <ExternalLink className="h-2.5 w-2.5" />
                              </a>
                            )}
                          </td>
                          <td className="p-3 font-mono text-[11px] text-blue-700">{p.email}</td>
                          <td className="p-3 max-w-[190px]">
                            <div className="flex items-start gap-1.5">
                              <span className="line-clamp-2 text-slate-700 flex-1">{p.subject}</span>
                              <button
                                onClick={() => openEditor(p)}
                                title="View / Edit Subject"
                                className="shrink-0 p-1 rounded hover:bg-slate-200 text-slate-600"
                              >
                                <Eye className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                          <td className="p-3 max-w-[190px]">
                            <div className="flex items-start gap-1.5">
                              <span className="line-clamp-2 text-slate-500 flex-1">{p.body}</span>
                              <button
                                onClick={() => openEditor(p)}
                                title="View / Edit Mail Content"
                                className="shrink-0 p-1 rounded hover:bg-slate-200 text-slate-600"
                              >
                                <Eye className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                          <td className="p-3">
                            <button
                              onClick={() => openEditor(p)}
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 px-2 py-1 text-[11px] text-slate-700"
                            >
                              <Paperclip className="h-3 w-3" />
                              {fileCount > 0 ? `+${fileCount} file${fileCount > 1 ? "s" : ""}` : "Attach"}
                            </button>
                          </td>
                          <td className="p-3">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                onClick={() => openEditor(p, true)}
                                className="rounded-md bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 px-2.5 py-1 text-[11px] font-semibold"
                              >
                                Schedule
                              </button>
                              <button
                                disabled={Boolean(busyAction)}
                                onClick={() => runAction("save_draft", { professorId: p.id })}
                                className="rounded-md bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 px-2.5 py-1 text-[11px] font-semibold"
                              >
                                Draft
                              </button>
                              <button
                                disabled={Boolean(busyAction)}
                                onClick={() => runAction("send_one", { professorId: p.id })}
                                className="rounded-md bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 text-[11px] font-semibold"
                              >
                                Send
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {pagedRows.length === 0 && (
                      <tr>
                        <td colSpan={10} className="p-8 text-center text-slate-400">
                          No professors found. Use Setup Wizard to load 36 verified China professors or run AI Discovery.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              <div className="flex items-center justify-between text-xs text-slate-600 px-1">
                <span>
                  Showing {filtered.length === 0 ? 0 : (page - 1) * rowsPerPage + 1}–
                  {Math.min(page * rowsPerPage, filtered.length)} of {filtered.length} professors
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    disabled={page <= 1}
                    onClick={() => setPage((p) => p - 1)}
                    className="rounded border border-slate-300 bg-white px-2.5 py-1 disabled:opacity-40"
                  >
                    Prev
                  </button>
                  <span className="px-2 font-medium">Page {page} / {totalPages}</span>
                  <button
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => p + 1)}
                    className="rounded border border-slate-300 bg-white px-2.5 py-1 disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            </div>
          )}

          {tab === "logs" && (
            <div className="rounded-xl bg-white border border-slate-200 divide-y divide-slate-100">
              {logs.map((l, i) => (
                <div key={l.id || i} className="px-4 py-3 text-xs flex items-center justify-between gap-3">
                  <div>
                    <span className="font-semibold text-navy uppercase mr-2">{l.action}</span>
                    <span className="text-slate-700">{l.summary}</span>
                  </div>
                  <span className="text-slate-400 whitespace-nowrap">
                    {l.created_at ? new Date(l.created_at).toLocaleString() : ""}
                  </span>
                </div>
              ))}
              {logs.length === 0 && <div className="p-8 text-center text-slate-400 text-xs">No logs yet.</div>}
            </div>
          )}
        </main>
      )}

      {/* ════════════════════════════════════════════════════════════════
          MODAL 1: DASHBOARD LOGIN & REGISTER POPUP
         ════════════════════════════════════════════════════════════════ */}
      {authModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white shadow-xl border border-slate-200 p-6 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-lg font-bold text-navy">
                  {authMode === "login" ? "Dashboard Access" : "Register New User"}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {authMode === "login"
                    ? "Enter your approved username/email and password"
                    : "Approval email will be sent to farhanmurtaza54@gmail.com"}
                </p>
              </div>
              <button onClick={() => setAuthModalOpen(false)} className="p-1 rounded hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>

            {authMsg && (
              <div
                className={`rounded-lg px-3 py-2 text-xs font-medium border ${
                  authMsg.type === "ok"
                    ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                    : "bg-rose-50 text-rose-800 border-rose-200"
                }`}
              >
                {authMsg.text}
              </div>
            )}

            {authMode === "login" ? (
              <form onSubmit={handleLogin} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Username or Email</label>
                  <input
                    required
                    value={loginId}
                    onChange={(e) => setLoginId(e.target.value)}
                    placeholder="Enter username or email"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-navy"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Password</label>
                  <div className="relative">
                    <input
                      required
                      type={showPw ? "text" : "password"}
                      value={loginPw}
                      onChange={(e) => setLoginPw(e.target.value)}
                      placeholder="Enter password"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 pr-9 text-sm outline-none focus:border-navy"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPw((s) => !s)}
                      className="absolute right-2.5 top-2.5 text-slate-400"
                    >
                      {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <button
                  disabled={authBusy}
                  className="w-full rounded-lg bg-navy hover:bg-navy-light text-white py-2.5 text-sm font-semibold disabled:opacity-50"
                >
                  {authBusy ? "Checking..." : "Login to Dashboard"}
                </button>
                <div className="pt-2 border-t border-slate-100 text-center">
                  <button
                    type="button"
                    onClick={() => { setAuthMode("register"); setAuthMsg(null); }}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:underline"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Register New User
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleRegister} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Username</label>
                  <input
                    required
                    value={regUser}
                    onChange={(e) => setRegUser(e.target.value)}
                    placeholder="e.g., farhan"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
                  <input
                    required
                    type="email"
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="you@gmail.com"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Password (min 6 chars)</label>
                  <input
                    required
                    type="password"
                    value={regPw}
                    onChange={(e) => setRegPw(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <button
                  disabled={authBusy}
                  className="w-full rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white py-2.5 text-sm font-semibold disabled:opacity-50"
                >
                  {authBusy ? "Submitting..." : "Request Account Approval"}
                </button>
                <div className="pt-2 border-t border-slate-100 text-center">
                  <button
                    type="button"
                    onClick={() => { setAuthMode("login"); setAuthMsg(null); }}
                    className="text-xs font-semibold text-slate-600 hover:underline"
                  >
                    ← Back to Login
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════
          MODAL 2: EDIT EMAIL, MULTIPLE ATTACHMENTS & SCHEDULE
         ════════════════════════════════════════════════════════════════ */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl bg-white shadow-xl border border-slate-200 p-6 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-base font-bold text-navy">
                  Edit Email — {editing.name} ({editing.university})
                </h3>
                <span
                  className={`inline-block mt-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    campaign.test_mode
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-rose-100 text-rose-800"
                  }`}
                >
                  {campaign.test_mode
                    ? `TEST MODE ON → Sending ONLY to ${campaign.test_email}`
                    : `LIVE MODE → Sending to ${editing.email}`}
                </span>
              </div>
              <button onClick={() => setEditing(null)} className="p-1 rounded hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Subject Line</label>
              <input
                value={editSubject}
                onChange={(e) => setEditSubject(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-navy"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Email Body</label>
              <textarea
                rows={8}
                value={editBody}
                onChange={(e) => setEditBody(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-navy"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Multiple File Attachments</label>
              <label className="flex items-center justify-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 py-3 px-4 cursor-pointer hover:border-navy text-xs text-slate-600">
                <Paperclip className="h-4 w-4" />
                Click to attach multiple files (CV, Transcript, English Letter, Proposal — max 2.5 MB each)
                <input
                  type="file"
                  multiple
                  className="hidden"
                  onChange={(e) => handleMultiAttach(e.target.files)}
                />
              </label>
              {editAttachments.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-2.5">
                  {editAttachments.map((f, idx) => (
                    <span
                      key={`${f.name}-${idx}`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700"
                    >
                      <FileText className="h-3.5 w-3.5 text-slate-500" />
                      {f.name} <span className="text-[10px] text-slate-400">({formatFileSize(f.size)})</span>
                      <button
                        onClick={() => setEditAttachments((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-rose-500 hover:text-rose-700"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
              <div className="flex items-center gap-2">
                <input
                  type="datetime-local"
                  value={editSchedule}
                  onChange={(e) => setEditSchedule(e.target.value)}
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <button
                  disabled={Boolean(busyAction) || !editSchedule}
                  onClick={() =>
                    runAction("schedule_one", {
                      professorId: editing.id,
                      scheduled_at: editSchedule,
                      subject: editSubject,
                      body: editBody,
                      attachments: editAttachments,
                    })
                  }
                  className="rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white px-3.5 py-2 text-xs font-semibold"
                >
                  Schedule
                </button>
              </div>
              <div className="flex items-center gap-2">
                <button
                  disabled={Boolean(busyAction)}
                  onClick={() =>
                    runAction("save_draft", {
                      professorId: editing.id,
                      subject: editSubject,
                      body: editBody,
                      attachments: editAttachments,
                    })
                  }
                  className="rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700"
                >
                  Save Draft
                </button>
                <button
                  disabled={Boolean(busyAction)}
                  onClick={() =>
                    runAction("send_one", {
                      professorId: editing.id,
                      subject: editSubject,
                      body: editBody,
                      attachments: editAttachments,
                    })
                  }
                  className="rounded-lg bg-navy hover:bg-navy-light text-white px-4 py-2 text-xs font-semibold"
                >
                  {campaign.test_mode ? "Send Test Email" : "Send Now"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
