import { NextRequest, NextResponse } from "next/server";
import {
  createSessionToken,
  getAdminApprovalEmail,
  hashPassword,
  SESSION_COOKIE,
  verifyPassword,
} from "@/lib/auth";
import { createUser, extractErrorMessage, findUserByIdentifier, isSupabaseConfigured } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const { identifier, password } = await req.json();
    const idStr = String(identifier || "").trim();
    const pwStr = String(password || "");
    if (!idStr || !pwStr) {
      return NextResponse.json({ error: "Enter both username/email and password." }, { status: 400 });
    }

    if (!isSupabaseConfigured()) {
      return NextResponse.json(
        { error: "Supabase is not configured on Vercel yet." },
        { status: 500 }
      );
    }

    let user = await findUserByIdentifier(idStr);

    // Optional convenience bootstrap: if ADMIN_USERNAME + ADMIN_PASSWORD env vars match, auto-seed admin
    const envAdminUser = (process.env.ADMIN_USERNAME || "").trim().toLowerCase();
    const envAdminPass = process.env.ADMIN_PASSWORD || "";
    const envAdminEmail = getAdminApprovalEmail().toLowerCase();

    if (
      !user &&
      envAdminUser &&
      envAdminPass &&
      (idStr.toLowerCase() === envAdminUser || idStr.toLowerCase() === envAdminEmail) &&
      pwStr === envAdminPass
    ) {
      user = await createUser({
        username: envAdminUser,
        email: envAdminEmail,
        password_hash: hashPassword(envAdminPass),
        role: "admin",
        status: "approved",
      });
    }

    if (!user) {
      return NextResponse.json({ error: "Account not found. Please register first." }, { status: 401 });
    }
    if (!verifyPassword(pwStr, user.password_hash)) {
      return NextResponse.json({ error: "Invalid password." }, { status: 401 });
    }
    if (user.status === "pending") {
      return NextResponse.json(
        { error: `Your account is awaiting admin approval (${getAdminApprovalEmail()}).` },
        { status: 403 }
      );
    }
    if (user.status === "rejected") {
      return NextResponse.json({ error: "Your registration request was rejected by the admin." }, { status: 403 });
    }

    const token = createSessionToken({
      uid: user.id,
      username: user.username,
      email: user.email,
      role: user.role,
    });

    const res = NextResponse.json({
      ok: true,
      user: { id: user.id, username: user.username, email: user.email, role: user.role },
    });
    res.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  } catch (err) {
    return NextResponse.json({ error: extractErrorMessage(err, "Login failed") }, { status: 500 });
  }
}
