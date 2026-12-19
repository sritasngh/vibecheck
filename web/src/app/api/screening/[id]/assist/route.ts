import { z } from "zod";
import { assistantReply } from "@/lib/screening/interviewer";
import { errorResponse } from "@/lib/screening/http";
import { SessionError } from "@/lib/screening/session";
import { getSession, updateSession } from "@/lib/screening/store";
import type { HelpEntry } from "@/lib/screening/types";

export const maxDuration = 60;

const MAX_HELP = 40;
const Body = z.object({ message: z.string().trim().min(1).max(2000) });

/** POST /api/screening/:id/assist { message } → { entry }. Every exchange is logged for the recruiter. */
export async function POST(request: Request, ctx: RouteContext<"/api/screening/[id]/assist">) {
  const { id } = await ctx.params;
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const parsed = Body.safeParse(json);
  if (!parsed.success) return Response.json({ error: "Message is empty or too long" }, { status: 400 });
  try {
    const s = await getSession(id);
    if (!s) throw new SessionError("Session not found", 404);
    if (s.status !== "work") throw new SessionError("The assistant is only available during the work stage", 409);
    if (s.help.length >= MAX_HELP) throw new SessionError("Help limit reached for this session", 429);
    // LLM call outside the session lock; append afterwards.
    const reply = await assistantReply(s, parsed.data.message);
    const entry: HelpEntry = { at: new Date().toISOString(), question: parsed.data.message, ...reply };
    await updateSession(id, (cur) => {
      cur.help.push(entry);
    });
    return Response.json({ entry });
  } catch (err) {
    return errorResponse(err, "assist failed");
  }
}
