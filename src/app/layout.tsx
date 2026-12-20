import "./globals.css";
import type { Metadata } from "next";
import { Barlow_Condensed, Inter } from "next/font/google";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const display = Barlow_Condensed({
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  variable: "--font-display",
});

export const metadata: Metadata = {
  title: "ClearBrief — Evidence-Backed Brief Review",
  description: "Turn a vague client request into a verified brief: Confirmed, Unclear, Missing.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${display.variable} scroll-smooth`}>
      <body className="min-h-screen bg-[#0A0A0A] font-sans text-[#F5F5F5] antialiased selection:bg-[#C9F269] selection:text-[#0A0A0A]">
        {children}
      </body>
    </html>
  );
}
