import { ImapFlow } from "imapflow";
import type { Professor } from "./types";

export function isImapConfigured(): boolean {
  return Boolean(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);
}

export interface DetectedReply {
  professorId: number;
  name: string;
  email: string;
  snippet: string;
}

export async function checkInboxReplies(professors: Professor[]): Promise<DetectedReply[]> {
  if (!isImapConfigured()) return [];

  const awaiting = professors.filter((p) => p.status === "sent" || p.status === "followup_sent");
  if (awaiting.length === 0) return [];

  const byEmail = new Map<string, Professor>();
  for (const p of awaiting) {
    if (p.email) byEmail.set(p.email.toLowerCase(), p);
  }

  const client = new ImapFlow({
    host: "imap.gmail.com",
    port: 993,
    secure: true,
    auth: {
      user: process.env.GMAIL_USER!,
      pass: process.env.GMAIL_APP_PASSWORD!.replace(/\s+/g, ""),
    },
    logger: false,
  });

  const replies: DetectedReply[] = [];
  const since = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);

  try {
    await client.connect();
    const lock = await client.getMailboxLock("INBOX");
    try {
      for await (const msg of client.fetch({ since }, { envelope: true })) {
        const fromAddr = msg.envelope?.from?.[0]?.address?.toLowerCase();
        if (!fromAddr) continue;
        const prof = byEmail.get(fromAddr);
        if (!prof) continue;
        replies.push({
          professorId: prof.id,
          name: prof.name,
          email: prof.email,
          snippet: msg.envelope?.subject || "Reply received",
        });
        byEmail.delete(fromAddr);
      }
    } finally {
      lock.release();
    }
    await client.logout();
  } catch {
    try {
      await client.logout();
    } catch {
      // ignore
    }
  }

  return replies;
}
