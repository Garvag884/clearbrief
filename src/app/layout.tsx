import "./globals.css";
import type { Metadata } from "next";
import localFont from "next/font/local";

const inter = localFont({
  src: [
    { path: "../../public/fonts/inter-regular.otf", weight: "400", style: "normal" },
    { path: "../../public/fonts/inter-medium.otf", weight: "500", style: "normal" },
    { path: "../../public/fonts/inter-semibold.otf", weight: "600", style: "normal" },
    { path: "../../public/fonts/inter-bold.otf", weight: "700", style: "normal" },
  ],
  variable: "--font-inter",
  display: "swap",
});
const display = localFont({
  src: "../../public/fonts/inter-display-bold.otf",
  variable: "--font-display",
  weight: "700",
  display: "swap",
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
