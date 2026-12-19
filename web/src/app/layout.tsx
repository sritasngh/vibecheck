import type { Metadata } from "next";
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";
import { Suspense } from "react";
import { Nav, NavBar } from "./nav";
import { THEME_SCRIPT } from "./theme-toggle";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
const instrumentSerif = Instrument_Serif({
  variable: "--font-instrument-serif",
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
});

export const metadata: Metadata = {
  title: { default: "vibecheck", template: "%s · vibecheck" },
  description: "Hiring should test how people build with AI, not how well they write resumes.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // Dark by default; the inline script swaps in a saved choice before paint (hence suppressHydrationWarning).
    <html
      lang="en"
      data-theme="dark"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} ${instrumentSerif.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col bg-paper text-ink" suppressHydrationWarning>
        {/* The nav is a <header> directly in <body>, so the round page can still hide it (globals.css). */}
        <Suspense fallback={<NavBar path="" />}>
          <Nav />
        </Suspense>
        {children}
      </body>
    </html>
  );
}
