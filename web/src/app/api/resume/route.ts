import { ResumeError, resumeToText } from "@/lib/profile/extract-text";
import { parseResume } from "@/lib/profile/parse-resume";

export const maxDuration = 120;

/**
 * POST /api/resume (multipart/form-data, field "file": PDF/DOCX/TXT)
 * → { profile } for the user to review and edit before matching.
 * The file itself is not stored; only the parsed profile is cached.
 */
export async function POST(request: Request) {
  let file: FormDataEntryValue | null;
  try {
    file = (await request.formData()).get("file");
  } catch {
    return Response.json({ error: "Send the resume as multipart form data (field 'file')." }, { status: 400 });
  }
  if (!(file instanceof File)) {
    return Response.json({ error: "No resume file received." }, { status: 400 });
  }
  try {
    const text = await resumeToText(file);
    const { profile, cached } = await parseResume(text);
    return Response.json({ profile, cached });
  } catch (err) {
    if (err instanceof ResumeError) return Response.json({ error: err.message }, { status: 422 });
    console.error("resume parse failed:", err);
    return Response.json({ error: "Couldn't parse this resume. Try another file." }, { status: 500 });
  }
}
