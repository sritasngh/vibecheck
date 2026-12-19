# 03: Resources and Budget

_Last updated: 2026-12-19_

## What we have

| Resource | Source | What it covers | Status |
|---|---|---|---|
| **Divyam AI** | ₹5,500 credits, already received | All LLM work: matching re-rank, resume tailoring, scenario generation, screening assistant, final analysis | Required. OpenAI-compatible router at 50% of frontier price |
| **ElevenLabs Creator** | Hackathon | Voice intro (TTS) and voice follow-up (Agents) | Have the account |
| **Hirist MCP** | Personal key | Jobs, candidates, matching, applications, insights (read-only) | Have a key. See [02: Hirist MCP](02-hirist-mcp.md) |

## Divyam AI ([divyam.ai](https://divyam.ai/) · [docs](https://docs.divyam.ai/))
Read on 2026-12-19 from the public site and docs. Some per-model details are only visible in the console.

**What it is:** a hosted **LLM router/gateway with an evaluation layer**. It's one API in front of 100+ models (OpenAI, Anthropic, Google, Meta, DeepSeek, Mistral, Qwen, Bedrock and others). It sends each request to the lowest-cost model that meets the quality bar, and falls back to another model if one fails. Hosted in India.

| | |
|---|---|
| **OpenAI-compatible** | ✅ `https://api.preview.divyam.ai/v1` (`/chat/completions`, `/responses`, `/models`) |
| Anthropic-style | `https://api.preview.divyam.ai/anthropic` (`/v1/messages`) |
| Gemini-style | `https://api.preview.divyam.ai/gemini` |
| Auth | `Authorization: Bearer divyam-sw-v1-...` |
| Model IDs | Prefixed `divyam-as/`, e.g. `divyam-as/claude-opus-5-5`. IDs not in the catalog fail. |
| Features | Tool calling, streaming, structured JSON output, image and audio inputs (depends on the model) |
| **Pricing** | **A flat 50% of the frontier model's price**, billed per million tokens (input, output, cache read, cache write). Prepaid credits. |
| Overhead | Under 50 ms per request. 99%+ uptime SLA. |
| Rate limits | Only your plan's and the model provider's limits. Divyam adds none. |
| Embeddings | Mentioned in the FAQ, but **no `/embeddings` endpoint in the API reference**. Unverified, and we don't need it: Hirist does the matching. |
| Speech-to-text / TTS | ❌ Not offered. ElevenLabs covers voice. |
| ⚠️ Data | **Keeps request logs, and deletion on request isn't available yet.** Fine for fictional Hirist data. Real candidate data in production would raise DPDP Act questions. |

**Our account (checked 2026-12-19):** `GET /v1/models` lists **one model: `divyam-as/claude-opus-5-5`**. JSON-schema structured output works. So there's no cheap-model tier: every call is Opus-class at half price. Keep calls few, small and cached.

**Measured:** one fresh job-matcher run (12 evaluations) is about 55k input + 17k output tokens.

**Still to check in the console** ([console.preview.divyam.ai/models](https://console.preview.divyam.ai/models)):
- [ ] Is the ₹5,500 shown as INR, or converted to USD credits (about $60)? The docs only ever show USD.
- [ ] Per-model rates and context windows for the models we choose.
- [ ] The API is on a **`preview`** hostname. Expect occasional changes.

**How we'll use it:** with only one model available, cost control comes from **calling it less**: deterministic pre-filtering before any LLM call, caching every result, short outputs, and once-per-job work (scenarios, TTS intro) reused across candidates. `DIVYAM_MODEL_FAST` / `DIVYAM_MODEL_SMART` env vars are ready in case more models are enabled.
- Being **OpenAI-compatible** means we can plug it into **ElevenLabs agents as a custom LLM** (check in the ElevenLabs dashboard), so every LLM call is billed to Divyam.

## ElevenLabs Creator
- **Agents (live voice conversation):** about **275 call minutes/month**, up to 10 concurrent calls. Some sources say 250, so **check the dashboard**.
- **TTS/API credits:** a separate pool of about 100k+ credits/month.
- If ElevenLabs agents accept a **custom OpenAI-compatible LLM**, Divyam can run the agent's reasoning, so all LLM spend stays on one bill. **Check in the dashboard.**

## Voice budget math

| Approach | Agent minutes per candidate | Candidates/month (275 min) |
|---|---|---|
| Live intro (5 min) + live follow-up (15 min) | ~20 | **~13** |
| **Pre-generated TTS intro + live follow-up (10–15 min)** | ~10–15 | **~20–25** |
| As pitched: 50 candidates per job | 1,000 | Not feasible on Creator |

**Recommendation:** generate the intro **once per job with TTS**, since it's the same for every candidate, and use **live agent minutes only for the follow-up**, capped at 10–15 minutes. That's enough to prove the concept and run a demo.

## LLM budget: to estimate once Divyam pricing is known
Expected LLM calls per screened candidate:
- Scenario generation: **once per job**, not per candidate, so the cost is spread across everyone.
- Screening assistant chat during the build: about 5–20 turns.
- Final analysis of the prototype, chat log and voice transcript: one large-context call.
- Candidate side: re-ranking and explanations (small), plus resume tailoring (medium) for each selected job.
