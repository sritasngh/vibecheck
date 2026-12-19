// Client-side: tailored resume → one-page, ATS-friendly A4 PDF (real text, single column).
import { jsPDF } from "jspdf";
import type { TailoredResume } from "./types";

export interface Contact {
  email: string;
  phone: string;
  link: string;
  city: string;
}

export function resumePdf(name: string, contact: Contact, r: TailoredResume): jsPDF {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const M = 16;
  const W = 210 - 2 * M;
  let y = M;

  const ensure = (h: number) => {
    if (y + h > 297 - M) {
      doc.addPage();
      y = M;
    }
  };
  const text = (s: string, size: number, opts: { bold?: boolean; color?: number; gap?: number; indent?: number } = {}) => {
    doc.setFont("helvetica", opts.bold ? "bold" : "normal");
    doc.setFontSize(size);
    doc.setTextColor(opts.color ?? 20);
    const lines = doc.splitTextToSize(s, W - (opts.indent ?? 0)) as string[];
    const lh = size * 0.42;
    ensure(lines.length * lh);
    doc.text(lines, M + (opts.indent ?? 0), y);
    y += lines.length * lh + (opts.gap ?? 1);
  };
  const section = (title: string) => {
    y += 2;
    ensure(8);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.setTextColor(20);
    doc.text(title.toUpperCase(), M, y);
    y += 1.5;
    doc.setDrawColor(180);
    doc.line(M, y, M + W, y);
    y += 4.5;
  };

  text(name || "Your Name", 20, { bold: true, gap: 1.5 });
  text(r.headline, 11.5, { color: 70, gap: 1.5 });
  const contactLine = [contact.city, contact.email, contact.phone, contact.link].filter(Boolean).join("  ·  ");
  if (contactLine) text(contactLine, 9, { color: 90, gap: 1 });

  section("Summary");
  text(r.summary, 9.5, { gap: 1 });

  if (r.skills.length) {
    section("Skills");
    text(r.skills.join("  ·  "), 9.5, { gap: 1 });
  }

  if (r.experience.length) {
    section("Experience");
    for (const e of r.experience) {
      ensure(10);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      doc.setTextColor(20);
      doc.text(`${e.designation} — ${e.company}`, M, y);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      doc.setTextColor(90);
      doc.text(e.period, M + W, y, { align: "right" });
      y += 4.5;
      for (const b of e.bullets) {
        ensure(5);
        doc.setFontSize(9.5);
        doc.setTextColor(20);
        doc.text("•", M + 1, y);
        text(b, 9.5, { indent: 5, gap: 0.8 });
      }
      y += 1.5;
    }
  }

  if (r.projects.length) {
    section("Projects");
    for (const p of r.projects) text(`${p.name} — ${p.line}`, 9.5, { gap: 1 });
  }

  if (r.education.length) {
    section("Education");
    for (const e of r.education) text(e, 9.5, { gap: 0.8 });
  }
  return doc;
}

export function pdfFileName(name: string, jobTitle: string) {
  const slug = (s: string) => s.replace(/\(.*?\)/g, "").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 40);
  return `${slug(name || "resume")}-${slug(jobTitle)}.pdf`;
}
