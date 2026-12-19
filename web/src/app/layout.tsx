import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "vibecheck",
  description: "Hiring should test how people build with AI, not how well they write resumes.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col bg-stone-50 text-stone-900">
        <header className="border-b border-stone-200 bg-white">
          <nav className="mx-auto flex max-w-6xl items-center gap-6 px-6 py-3 text-sm">
            <Link href="/" className="font-semibold tracking-tight">
              vibecheck
            </Link>
            <Link href="/candidate" className="text-stone-600 hover:text-stone-900">
              Candidate
            </Link>
            <span className="text-stone-400" title="Being built by the other half of the team">
              Recruiter (soon)
            </span>
          </nav>
        </header>
        {children}
      </body>
    </html>
  );
}
