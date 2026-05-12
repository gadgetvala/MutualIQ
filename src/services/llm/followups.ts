/**
 * Generate 3 short follow-up suggestions after an assistant reply.
 * Uses the existing non-streaming server-fn proxy and asks the
 * model to return strict JSON. Falls back to a sensible default on failure.
 */
import { generateLLMResponse, type LLMMessage } from "./index";

const FOLLOWUP_SYSTEM = `You generate 3 short follow-up question suggestions a user might ask next about their mutual fund portfolio.

Rules:
- Output STRICT JSON only, no markdown, no fences.
- Shape: {"suggestions": ["...", "...", "..."]}
- Each suggestion <= 60 characters.
- Make them specific, action-oriented, and grounded in the prior conversation.
- Do not repeat the user's previous question verbatim.`;

export async function generateFollowUps(
  history: Array<{ role: "user" | "assistant"; content: string }>,
): Promise<string[]> {
  const trimmed = history.slice(-6); // last few turns is enough
  const transcript = trimmed
    .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content.slice(0, 600)}`)
    .join("\n\n");

  const messages: LLMMessage[] = [
    { role: "system", content: FOLLOWUP_SYSTEM },
    {
      role: "user",
      content: `Conversation so far:\n\n${transcript}\n\nReturn 3 follow-up suggestions as JSON.`,
    },
  ];

  try {
    const raw = await generateLLMResponse(messages, { normalizeStructuredOutput: false });
    const match = raw.match(/\{[\s\S]*"suggestions"[\s\S]*\}/);
    if (!match) return [];
    const parsed = JSON.parse(match[0]);
    if (!Array.isArray(parsed.suggestions)) return [];
    return parsed.suggestions
      .filter((s: unknown): s is string => typeof s === "string")
      .map((s: string) => s.trim())
      .filter(Boolean)
      .slice(0, 3);
  } catch (err) {
    console.warn("[MutualIQ Chat] follow-up generation failed", err);
    return [];
  }
}
