import type { Professor } from "./types";

// Optimal UTC hour window for academic morning cold emails (approx 08:30–10:30 AM professor local time)
const COUNTRY_UTC_START_HOUR: Record<string, { utcHour: number; utcMinute: number; label: string }> = {
  china: { utcHour: 0, utcMinute: 35, label: "CST (UTC+8) · 08:35 AM local / 05:35 AM PKT" },
  japan: { utcHour: 23, utcMinute: 35, label: "JST (UTC+9) · 08:35 AM local / 04:35 AM PKT" },
  "south korea": { utcHour: 23, utcMinute: 45, label: "KST (UTC+9) · 08:45 AM local / 04:45 AM PKT" },
  malaysia: { utcHour: 0, utcMinute: 45, label: "MYT (UTC+8) · 08:45 AM local / 05:45 AM PKT" },
  singapore: { utcHour: 0, utcMinute: 45, label: "SGT (UTC+8) · 08:45 AM local / 05:45 AM PKT" },
  australia: { utcHour: 22, utcMinute: 30, label: "AEST · 08:30 AM local" },
  germany: { utcHour: 7, utcMinute: 45, label: "CET (UTC+1) · 08:45 AM local / 12:45 PM PKT" },
  switzerland: { utcHour: 7, utcMinute: 45, label: "CET (UTC+1) · 08:45 AM local / 12:45 PM PKT" },
  france: { utcHour: 7, utcMinute: 50, label: "CET (UTC+1) · 08:50 AM local / 12:50 PM PKT" },
  italy: { utcHour: 7, utcMinute: 55, label: "CET (UTC+1) · 08:55 AM local / 12:55 PM PKT" },
  sweden: { utcHour: 7, utcMinute: 45, label: "CET (UTC+1) · 08:45 AM local / 12:45 PM PKT" },
  netherlands: { utcHour: 7, utcMinute: 45, label: "CET (UTC+1) · 08:45 AM local / 12:45 PM PKT" },
  "united kingdom": { utcHour: 8, utcMinute: 45, label: "GMT (UTC+0) · 08:45 AM local / 01:45 PM PKT" },
  uk: { utcHour: 8, utcMinute: 45, label: "GMT (UTC+0) · 08:45 AM local / 01:45 PM PKT" },
  "united states": { utcHour: 13, utcMinute: 45, label: "EST (UTC-5) · 08:45 AM local / 06:45 PM PKT" },
  usa: { utcHour: 13, utcMinute: 45, label: "EST (UTC-5) · 08:45 AM local / 06:45 PM PKT" },
  canada: { utcHour: 13, utcMinute: 45, label: "EST (UTC-5) · 08:45 AM local / 06:45 PM PKT" },
};

function nextWeekday(base: Date): Date {
  const d = new Date(base.getTime());
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) {
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return d;
}

export interface ScheduleAssignment {
  id: number;
  email: string;
  country: string;
  scheduled_at: string;
  timezone_note: string;
}

/**
 * Computes staggered timezone-matched morning send times across Mon–Fri.
 * Randomizes gap (8–22 min) to keep Gmail sending natural and spam-safe.
 */
export function buildAgenticSchedule(
  professors: Professor[],
  dailyLimit = 6
): ScheduleAssignment[] {
  const perCountryIndex = new Map<string, number>();
  const now = new Date();
  const assignments: ScheduleAssignment[] = [];

  for (const prof of professors) {
    if (prof.status === "sent" || prof.status === "replied" || prof.status === "interview" || prof.status === "accepted" || prof.status === "use_online_form" || prof.status === "skipped") {
      continue;
    }
    const key = (prof.country || "China").trim().toLowerCase();
    const tz = COUNTRY_UTC_START_HOUR[key] || { utcHour: 1, utcMinute: 0, label: "08:30–10:30 AM estimated local" };

    const idx = perCountryIndex.get(key) || 0;
    perCountryIndex.set(key, idx + 1);

    const dayOffset = Math.floor(idx / Math.max(1, dailyLimit));
    const slotInDay = idx % Math.max(1, dailyLimit);

    let sendDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), tz.utcHour, tz.utcMinute, 0));
    if (sendDate.getTime() <= now.getTime() + 10 * 60 * 1000) {
      sendDate.setUTCDate(sendDate.getUTCDate() + 1);
    }
    sendDate.setUTCDate(sendDate.getUTCDate() + dayOffset);
    sendDate = nextWeekday(sendDate);

    // Randomize 8-22 min spacing per slot
    const jitter = slotInDay * 14 + Math.floor(Math.random() * 8);
    sendDate.setUTCMinutes(sendDate.getUTCMinutes() + jitter);

    assignments.push({
      id: prof.id,
      email: prof.email,
      country: prof.country || "China",
      scheduled_at: sendDate.toISOString(),
      timezone_note: tz.label,
    });
  }

  return assignments;
}
