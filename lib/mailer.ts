import nodemailer from "nodemailer";
import type { AttachmentFile, CampaignConfig, OutreachStats, Professor } from "./types";

export function isSmtpConfigured(): boolean {
  return Boolean(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);
}

function getTransporter() {
  return nodemailer.createTransport({
    service: "gmail",
    auth: {
      user: process.env.GMAIL_USER,
      pass: process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, ""),
    },
  });
}

function decodeBase64(raw: string): Buffer {
  const cleaned = raw.replace(/^data:[^;]+;base64,/, "");
  return Buffer.from(cleaned, "base64");
}

function buildMailAttachments(prof: Professor, campaign?: CampaignConfig) {
  const list: Array<{ filename: string; content: Buffer; contentType?: string }> = [];

  // Per-professor multiple attachments take priority
  const profFiles: AttachmentFile[] = Array.isArray(prof.attachments) ? prof.attachments : [];
  for (const f of profFiles) {
    if (f?.base64 && f?.name) {
      list.push({
        filename: f.name,
        content: decodeBase64(f.base64),
        contentType: f.mimeType || "application/octet-stream",
      });
    }
  }

  // Fallback to default campaign CV if professor has no custom files attached
  if (list.length === 0 && campaign?.cv_base64 && campaign.cv_filename) {
    list.push({
      filename: campaign.cv_filename,
      content: decodeBase64(campaign.cv_base64),
      contentType: "application/pdf",
    });
  }

  return list;
}

export async function sendProfessorEmail(
  prof: Professor,
  campaign: CampaignConfig
): Promise<{ sentTo: string; testMode: boolean; simulated: boolean }> {
  const testMode = Boolean(campaign.test_mode);
  const destination = testMode
    ? (campaign.test_email || campaign.notify_email || process.env.GMAIL_USER || "")
    : prof.email;

  if (!destination || !destination.includes("@")) {
    throw new Error(testMode ? "Test Mode email address is missing." : "Professor official email is invalid.");
  }

  if (!isSmtpConfigured()) {
    return { sentTo: destination, testMode, simulated: true };
  }

  const driveUrl = campaign.cv_drive_url?.trim() || process.env.CV_LINK_URL?.trim();
  const testBanner = testMode
    ? `[TEST MODE PREVIEW — Real Recipient: ${prof.name} <${prof.email}>]\n----------------------------------------\n\n`
    : "";
  const footerLink = driveUrl ? `\n\nCV (Google Drive link): ${driveUrl}` : "";

  const subject = testMode ? `[TEST] ${prof.subject}` : prof.subject;
  const senderName = campaign.sender_name || process.env.SENDER_NAME || "Farhan Murtaza";

  const transporter = getTransporter();
  await transporter.sendMail({
    from: `"${senderName}" <${process.env.GMAIL_USER}>`,
    to: destination,
    replyTo: campaign.sender_email || process.env.GMAIL_USER,
    subject,
    text: `${testBanner}${prof.body}${footerLink}`,
    attachments: buildMailAttachments(prof, campaign),
  });

  return { sentTo: destination, testMode, simulated: false };
}

export async function sendFollowupEmail(
  prof: Professor,
  campaign: CampaignConfig
): Promise<{ sentTo: string; testMode: boolean; simulated: boolean }> {
  const testMode = Boolean(campaign.test_mode);
  const destination = testMode
    ? (campaign.test_email || campaign.notify_email || process.env.GMAIL_USER || "")
    : prof.email;

  if (!isSmtpConfigured()) {
    return { sentTo: destination, testMode, simulated: true };
  }

  const senderName = campaign.sender_name || process.env.SENDER_NAME || "Farhan Murtaza";
  const senderPhone = campaign.sender_phone || process.env.SENDER_PHONE || "";
  const senderEmail = campaign.sender_email || process.env.GMAIL_USER || "";

  const body = [
    `Dear Prof. ${prof.name.split(" ").slice(-1)[0]},`,
    "",
    `I hope this message finds you well. I am writing to kindly follow up on my previous email regarding ${campaign.degree_program} (${campaign.intake_term}) opportunities in your group at ${prof.university}.`,
    "",
    `I remain strongly interested in your work${prof.paper ? ` on "${prof.paper}"` : ""}, and I have re-attached my documents for your convenience. I would be grateful for any feedback or guidance.`,
    "",
    "Best regards,",
    senderName,
    senderEmail,
    senderPhone,
  ]
    .filter((line) => line !== undefined)
    .join("\n");

  const transporter = getTransporter();
  await transporter.sendMail({
    from: `"${senderName}" <${process.env.GMAIL_USER}>`,
    to: destination,
    replyTo: senderEmail,
    subject: `${testMode ? "[TEST] " : ""}Re: ${prof.subject}`,
    text: testMode
      ? `[TEST MODE FOLLOW-UP — Real Recipient: ${prof.name} <${prof.email}>]\n\n${body}`
      : body,
    attachments: buildMailAttachments(prof, campaign),
  });

  return { sentTo: destination, testMode, simulated: false };
}

export async function sendApprovalEmail(opts: {
  adminEmail: string;
  username: string;
  userEmail: string;
  approveUrl: string;
  rejectUrl: string;
}): Promise<{ simulated: boolean }> {
  if (!isSmtpConfigured()) return { simulated: true };

  const transporter = getTransporter();
  await transporter.sendMail({
    from: `"Outreach Dashboard Auth" <${process.env.GMAIL_USER}>`,
    to: opts.adminEmail,
    subject: `Approve New User Request: ${opts.username}`,
    html: `
      <div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px">
        <h2 style="color:#0f2942;margin-top:0">New Dashboard Registration Request</h2>
        <p>A new user wants access to your <b>Agentic Academic Outreach Tool</b>:</p>
        <ul>
          <li><b>Username:</b> ${opts.username}</li>
          <li><b>Email:</b> ${opts.userEmail}</li>
        </ul>
        <p>Only approve if you recognize this person:</p>
        <div style="margin:24px 0">
          <a href="${opts.approveUrl}" style="background:#059669;color:#ffffff;padding:10px 20px;border-radius:8px;text-decoration:none;font-weight:bold;margin-right:12px">Approve Account</a>
          <a href="${opts.rejectUrl}" style="background:#dc2626;color:#ffffff;padding:10px 20px;border-radius:8px;text-decoration:none;font-weight:bold">Reject Request</a>
        </div>
        <p style="font-size:12px;color:#64748b">These secure links expire in 7 days.</p>
      </div>
    `,
  });
  return { simulated: false };
}

export async function sendSummaryNotification(params: {
  campaign: CampaignConfig;
  stats: OutreachStats;
  dispatched: string[];
  newReplies: string[];
  followupsSent: string[];
  errors: string[];
}): Promise<{ simulated: boolean }> {
  const recipient = params.campaign.notify_same_email
    ? params.campaign.sender_email || process.env.GMAIL_USER
    : params.campaign.notify_email || process.env.NOTIFY_EMAIL || process.env.GMAIL_USER;

  if (!isSmtpConfigured() || !recipient) return { simulated: true };

  const lines = [
    `Agentic Academic Outreach Report — ${new Date().toISOString().slice(0, 10)}`,
    `Mode: ${params.campaign.test_mode ? "TEST MODE (ON)" : "LIVE MODE (OFF)"}`,
    "",
    `Total Professors: ${params.stats.total}`,
    `Pending: ${params.stats.pending}`,
    `Drafts: ${params.stats.draft}`,
    `Scheduled: ${params.stats.scheduled}`,
    `Emails Sent: ${params.stats.sent_total}`,
    `Replies Received: ${params.stats.replied}`,
    `Follow-Ups Sent: ${params.stats.followups_sent}`,
    "",
    `Dispatched This Run (${params.dispatched.length}): ${params.dispatched.join(", ") || "None"}`,
    `New Replies (${params.newReplies.length}): ${params.newReplies.join(", ") || "None"}`,
    `Follow-Ups Sent (${params.followupsSent.length}): ${params.followupsSent.join(", ") || "None"}`,
    params.errors.length ? `Errors: ${params.errors.join(" | ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const transporter = getTransporter();
  await transporter.sendMail({
    from: `"Academic Outreach Agent" <${process.env.GMAIL_USER}>`,
    to: recipient,
    subject: `[Outreach Report] Sent: ${params.stats.sent_total} | Scheduled: ${params.stats.scheduled} | Replies: ${params.stats.replied}`,
    text: lines,
  });

  return { simulated: false };
}
