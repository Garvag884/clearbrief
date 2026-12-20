import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "ClearBrief",
  description: "Turn a vague client request into a verified brief: Confirmed, Unclear, Missing.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-slate-50 text-slate-900 antialiased">{children}</body>
    </html>
  );
}
