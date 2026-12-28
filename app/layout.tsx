import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Agentic Academic Outreach Tool v3",
  description: "Free Vercel-ready academic professor outreach tool with multi-user approval login, Test Mode toggle, timezone-aware auto-scheduling, and multi-file attachments.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
