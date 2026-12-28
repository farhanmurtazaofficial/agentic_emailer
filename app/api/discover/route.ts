import { GoogleGenerativeAI } from "@google/generative-ai";
import { NextRequest, NextResponse } from "next/server";
import { addLog, extractErrorMessage, getCampaign, insertProfessors, saveCampaign } from "@/lib/db";
import type { Professor } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "GEMINI_API_KEY is missing. Add your free key in Vercel Environment Variables (Production)." },
        { status: 400 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const campaign = await getCampaign();
    const count = Math.max(1, Math.min(Number(body.count || 4), 10));
    const country = String(body.target_country || campaign.target_country);
    const field = String(body.research_field || campaign.research_field);
    const degree = String(body.degree_program || campaign.degree_program);
    const intake = String(body.intake_term || campaign.intake_term);
    const tone = String(body.email_tone || campaign.email_tone);
    const profType = String(body.professor_type || campaign.professor_type);
    const notes = String(body.targeting_notes || campaign.targeting_notes || "");
    const cvBase64 = body.cv_base64 || campaign.cv_base64;

    const genAI = new GoogleGenerativeAI(apiKey);
    const primaryModel = process.env.GEMINI_MODEL || "gemini-3.8-flash";
    const fallbackModel = process.env.GEMINI_FALLBACK_MODEL || "gemini-4-hydrogen";
    const candidates = primaryModel === fallbackModel ? [primaryModel] : [primaryModel, fallbackModel];

    const prompt = [
      `You are an academic research assistant helping a student apply for ${degree} (${intake}) in ${country}.`,
      `Target research field: ${field}.`,
      `Preferred professor profile: ${profType}.`,
      `Email tone & format: ${tone}.`,
      notes ? `Additional targeting guidance: ${notes}.` : "",
      `Find ${count} real, active university professors in ${country} (1 professor per unique university) whose research matches the candidate's CV and target field.`,
      `RULES:`,
      `- NEVER invent email addresses, URLs, or paper titles. If unsure of an official institutional email, put "VERIFY_EMAIL".`,
      `- Lead every email subject with the professor's recent paper/topic FIRST, then mention ${degree} (${intake}).`,
      `- Keep each email body 140-180 words, polite, specific to the professor's work and the candidate's CV.`,
      `Return ONLY a valid JSON array matching this schema:`,
      `[{"track":"...","country":"${country}","university":"...","tier_city":"...","department":"...","name":"...","designation":"...","email":"...","faculty_url":"...","scholar_url":"Not found","match":"...","paper":"...","paper_url":"...","limitation":"Not publicly listed","subject":"...","body":"...","notes":"AI-discovered — verify email & paper link before turning Test Mode OFF."}]`,
    ]
      .filter(Boolean)
      .join("\n");

    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
    if (cvBase64 && String(cvBase64).includes("application/pdf")) {
      parts.push({
        inlineData: {
          mimeType: "application/pdf",
          data: String(cvBase64).replace(/^data:[^;]+;base64,/, ""),
        },
      });
    }
    parts.push({ text: prompt });

    let raw = "";
    let lastErr: unknown = null;
    for (const modelName of candidates) {
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          const model = genAI.getGenerativeModel({
            model: modelName,
            generationConfig: { responseMimeType: "application/json" },
          });
          const result = await model.generateContent({ contents: [{ role: "user", parts }] });
          raw = result.response.text().trim();
          lastErr = null;
          break;
        } catch (err) {
          lastErr = err;
          const msg = extractErrorMessage(err);
          const isTransient = msg.includes("503") || msg.includes("429") || msg.toLowerCase().includes("high demand");
          if (!isTransient || attempt === 2) break;
          await new Promise((r) => setTimeout(r, 2000));
        }
      }
      if (raw) break;
    }
    if (!raw && lastErr) throw lastErr;

    const cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
    const startIdx = cleaned.indexOf("[");
    const endIdx = cleaned.lastIndexOf("]");
    const jsonStr = startIdx !== -1 && endIdx > startIdx ? cleaned.slice(startIdx, endIdx + 1) : cleaned;

    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonStr);
    } catch {
      throw new Error(`Gemini returned invalid JSON (first 200 chars): ${raw.slice(0, 200)}`);
    }
    if (!Array.isArray(parsed)) throw new Error("Gemini did not return a JSON array.");

    const rows: Omit<Professor, "id">[] = parsed.map((item) => ({
      track: String(item.track || field),
      country: String(item.country || country),
      university: String(item.university || "Unknown University"),
      tier_city: String(item.tier_city || country),
      department: String(item.department || ""),
      name: String(item.name || "Unknown"),
      designation: String(item.designation || "Professor"),
      email: String(item.email || "VERIFY_EMAIL"),
      faculty_url: String(item.faculty_url || "Not found"),
      scholar_url: String(item.scholar_url || "Not found"),
      match: String(item.match || ""),
      paper: String(item.paper || ""),
      paper_url: String(item.paper_url || "Not found"),
      limitation: String(item.limitation || "Not publicly listed"),
      subject: String(item.subject || `${degree} Inquiry — ${intake}`),
      body: String(item.body || ""),
      notes: String(item.notes || "AI-discovered — verify email before live send."),
      attachments: [],
      status: item.email && String(item.email).includes("@") ? "pending" : "skipped",
      scheduled_at: null,
      sent_at: null,
      replied_at: null,
      reply_snippet: null,
      followup_count: 0,
      last_followup_at: null,
    }));

    const inserted = await insertProfessors(rows, Boolean(body.replace_all));
    await saveCampaign({ setup_completed: true });
    await addLog({
      professor_id: null,
      action: "ai_discover",
      summary: `AI discovered ${inserted} professor records for ${country}.`,
      status: "ok",
    });

    return NextResponse.json({ ok: true, inserted, totalReturned: rows.length });
  } catch (err) {
    return NextResponse.json({ error: extractErrorMessage(err, "AI discovery failed") }, { status: 500 });
  }
}
