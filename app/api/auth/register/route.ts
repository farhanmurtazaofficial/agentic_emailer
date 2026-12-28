import { NextRequest, NextResponse } from "next/server";
import { createApprovalToken, getAdminApprovalEmail, hashPassword } from "@/lib/auth";
import { createUser, extractErrorMessage, findUserByIdentifier, isSupabaseConfigured } from "@/lib/db";
import { sendApprovalEmail } from "@/lib/mailer";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    if (!isSupabaseConfigured()) {
      return NextResponse.json({ error: "Supabase is not configured on Vercel yet." }, { status: 500 });
    }

    const { username, email, password } = await req.json();
    const u = String(username || "").trim().toLowerCase();
    const e = String(email || "").trim().toLowerCase();
    const p = String(password || "");

    if (!u || u.length < 3) {
      return NextResponse.json({ error: "Username must be at least 3 characters." }, { status: 400 });
    }
    if (!e || !e.includes("@")) {
      return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
    }
    if (!p || p.length < 6) {
      return NextResponse.json({ error: "Password must be at least 6 characters." }, { status: 400 });
    }

    const existingU = await findUserByIdentifier(u);
    const existingE = await findUserByIdentifier(e);
    if (existingU || existingE) {
      return NextResponse.json({ error: "Username or email is already registered." }, { status: 409 });
    }

    const adminEmail = getAdminApprovalEmail();
    const created = await createUser({
      username: u,
      email: e,
      password_hash: hashPassword(p),
      role: "user",
      status: "pending",
    });

    const baseUrl =
      process.env.APP_URL?.replace(/\/+$/, "") ||
      req.nextUrl.origin;

    const approveToken = createApprovalToken(created.id, "approve");
    const rejectToken = createApprovalToken(created.id, "reject");
    const approveUrl = `${baseUrl}/api/auth/approve?token=${encodeURIComponent(approveToken)}`;
    const rejectUrl = `${baseUrl}/api/auth/approve?token=${encodeURIComponent(rejectToken)}`;

    const mailRes = await sendApprovalEmail({
      adminEmail,
      username: created.username,
      userEmail: created.email,
      approveUrl,
      rejectUrl,
    });

    return NextResponse.json({
      ok: true,
      simulated: mailRes.simulated,
      message: mailRes.simulated
        ? `Request saved. Configure GMAIL_USER & GMAIL_APP_PASSWORD so approval email sends to ${adminEmail}.`
        : `Registration submitted! An approval email has been sent to ${adminEmail}. You can log in after approval.`,
    });
  } catch (err) {
    return NextResponse.json({ error: extractErrorMessage(err, "Registration failed") }, { status: 500 });
  }
}
