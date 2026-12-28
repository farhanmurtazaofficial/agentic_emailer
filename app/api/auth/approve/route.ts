import { NextRequest, NextResponse } from "next/server";
import { verifyApprovalToken } from "@/lib/auth";
import { findUserById, updateUserStatus } from "@/lib/db";

export const dynamic = "force-dynamic";

function htmlPage(title: string, message: string, color: string) {
  return new NextResponse(
    `<!DOCTYPE html>
    <html>
      <head><meta charset="utf-8"/><title>${title}</title></head>
      <body style="font-family:Arial,sans-serif;background:#f8fafc;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0">
        <div style="background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:36px;max-width:440px;text-align:center;box-shadow:0 4px 20px rgba(0,0,0,0.06)">
          <h1 style="color:${color};margin-top:0;font-size:22px">${title}</h1>
          <p style="color:#334155;font-size:15px;line-height:1.5">${message}</p>
          <a href="/" style="display:inline-block;margin-top:16px;background:#0f2942;color:#fff;padding:10px 22px;border-radius:8px;text-decoration:none;font-size:14px">Open Outreach Tool</a>
        </div>
      </body>
    </html>`,
    { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } }
  );
}

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token") || "";
  const verified = verifyApprovalToken(token);
  if (!verified) {
    return htmlPage("Invalid or Expired Link", "This approval link is invalid or has expired.", "#dc2626");
  }
  const user = await findUserById(verified.uid);
  if (!user) {
    return htmlPage("User Not Found", "No user record matches this approval link.", "#dc2626");
  }
  const newStatus = verified.decision === "approve" ? "approved" : "rejected";
  await updateUserStatus(user.id, newStatus);
  return htmlPage(
    newStatus === "approved" ? "Account Approved!" : "Request Rejected",
    newStatus === "approved"
      ? `<b>${user.username}</b> (${user.email}) can now log in to your Academic Outreach Dashboard.`
      : `<b>${user.username}</b> (${user.email}) has been rejected and cannot log in.`,
    newStatus === "approved" ? "#059669" : "#dc2626"
  );
}
