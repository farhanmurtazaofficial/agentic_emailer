import { NextRequest, NextResponse } from "next/server";
import { addLog, computeStats, extractErrorMessage, getCampaign, listProfessors, updateProfessor } from "@/lib/db";
import { sendFollowupEmail, sendProfessorEmail, sendSummaryNotification } from "@/lib/mailer";
import { checkInboxReplies } from "@/lib/replies";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const authHeader = req.headers.get("authorization");
  if (secret && authHeader !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized cron call" }, { status: 401 });
  }

  try {
    const campaign = await getCampaign();
    const { professors } = await listProfessors();
    const errors: string[] = [];

    // 1. Check IMAP replies
    const replies = await checkInboxReplies(professors);
    for (const r of replies) {
      await updateProfessor(r.professorId, {
        status: "replied",
        replied_at: new Date().toISOString(),
        reply_snippet: r.snippet,
      });
    }

    // 2. Dispatch due scheduled emails
    const nowMs = Date.now();
    const dueScheduled = professors.filter(
      (p) => p.status === "scheduled" && p.scheduled_at && new Date(p.scheduled_at).getTime() <= nowMs
    );
    const dispatched: string[] = [];
    for (const p of dueScheduled) {
      try {
        const res = await sendProfessorEmail(p, campaign);
        if (!res.testMode && !res.simulated) {
          await updateProfessor(p.id, { status: "sent", sent_at: new Date().toISOString(), scheduled_at: null });
        }
        dispatched.push(`${p.name} → ${res.sentTo}`);
      } catch (e) {
        errors.push(`${p.name}: ${extractErrorMessage(e)}`);
      }
    }

    // 3. Send due follow-ups
    const cutoff = nowMs - (campaign.followup_after_days || 6) * 24 * 60 * 60 * 1000;
    const dueFollowups = professors.filter(
      (p) =>
        p.status === "sent" &&
        (p.followup_count || 0) < (campaign.max_followups || 1) &&
        p.sent_at &&
        new Date(p.sent_at).getTime() <= cutoff
    );
    const followupsSent: string[] = [];
    for (const p of dueFollowups) {
      try {
        const res = await sendFollowupEmail(p, campaign);
        if (!res.testMode && !res.simulated) {
          await updateProfessor(p.id, {
            status: "followup_sent",
            followup_count: (p.followup_count || 0) + 1,
            last_followup_at: new Date().toISOString(),
          });
        }
        followupsSent.push(`${p.name} → ${res.sentTo}`);
      } catch (e) {
        errors.push(`Followup ${p.name}: ${extractErrorMessage(e)}`);
      }
    }

    const { professors: finalList } = await listProfessors();
    const stats = computeStats(finalList);

    if (dispatched.length > 0 || replies.length > 0 || followupsSent.length > 0 || errors.length > 0) {
      await sendSummaryNotification({
        campaign,
        stats,
        dispatched,
        newReplies: replies.map((r) => r.name),
        followupsSent,
        errors,
      });
    }

    await addLog({
      professor_id: null,
      action: "cron_run",
      summary: `Cron finished — Dispatched: ${dispatched.length}, Replies: ${replies.length}, Follow-Ups: ${followupsSent.length}`,
      status: errors.length ? "error" : "ok",
    });

    return NextResponse.json({ ok: true, dispatched, replies: replies.length, followupsSent, errors });
  } catch (err) {
    return NextResponse.json({ error: extractErrorMessage(err, "Cron failed") }, { status: 500 });
  }
}
