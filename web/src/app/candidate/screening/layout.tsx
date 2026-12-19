import type { Metadata } from "next";

export const metadata: Metadata = { title: { absolute: "My screening · vibecheck" } };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
