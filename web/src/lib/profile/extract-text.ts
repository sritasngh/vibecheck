import "server-only";
import mammoth from "mammoth";
import { extractText, getDocumentProxy } from "unpdf";

export const MAX_RESUME_BYTES = 5 * 1024 * 1024;
const MAX_TEXT_CHARS = 20_000;

export class ResumeError extends Error {}

/** PDF / DOCX / plain text → plain text. */
export async function resumeToText(file: File): Promise<string> {
  if (file.size > MAX_RESUME_BYTES) throw new ResumeError("Resume is larger than 5 MB.");
  const name = file.name.toLowerCase();
  const buf = new Uint8Array(await file.arrayBuffer());

  let text: string;
  if (file.type === "application/pdf" || name.endsWith(".pdf")) {
    const pdf = await getDocumentProxy(buf);
    const res = await extractText(pdf, { mergePages: true });
    text = Array.isArray(res.text) ? res.text.join("\n") : res.text;
  } else if (name.endsWith(".docx")) {
    text = (await mammoth.extractRawText({ buffer: Buffer.from(buf) })).value;
  } else if (file.type.startsWith("text/") || name.endsWith(".txt") || name.endsWith(".md")) {
    text = new TextDecoder().decode(buf);
  } else {
    throw new ResumeError("Upload a PDF, DOCX or TXT resume.");
  }

  text = text.replace(/\u0000/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  if (text.length < 200) {
    throw new ResumeError("Couldn't read enough text from this file. If it's a scanned PDF, upload a text-based one.");
  }
  return text.slice(0, MAX_TEXT_CHARS);
}

/** Remove contact details before the text leaves our server (Divyam keeps request logs). */
export function redactContacts(text: string): string {
  return text
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email]")
    .replace(/(?:\+?\d[\d\s().-]{8,}\d)/g, (m) => (m.replace(/\D/g, "").length >= 10 ? "[phone]" : m))
    .replace(/https?:\/\/\S+|www\.\S+/gi, "[link]")
    .replace(/\b(?:linkedin|github)\.com\/\S+/gi, "[link]");
}
