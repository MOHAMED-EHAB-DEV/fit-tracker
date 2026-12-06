import { ok, route } from "@/lib/api/route";
import { RATE_LIMITS } from "@/lib/security/rate-limit";
import { createGeminiConfig, generateContentWithFallback } from "@/lib/gemini/client";
import { WEEK_RESPONSE_SCHEMA, WEEK_SYSTEM_INSTRUCTION, buildWeekUserPrompt } from "@/lib/gemini/week-prompt";
import { orderedWeekdays } from "@/lib/time";
import { availableBlocks } from "@/lib/training/blocks";
import { loadWeekInputs } from "@/lib/training/week-apply";
import { buildWeekByRules, normalizeWeek, type WeekContext, type WeekProposal } from "@/lib/training/week-builder";
import { weekFormSchema } from "@/lib/validation/training";

// AI calls can be slow; give the function room before the platform cuts it off.
export const maxDuration = 60;

function parseModelJson(text: string | undefined): unknown {
  try {
    return JSON.parse((text || "").replace(/```json\s*|```/g, "").trim() || "null");
  } catch {
    return null;
  }
}

/**
 * Proposes a week from the form ("Build my week"). Nothing is saved: the user
 * reviews the proposal and applies it. When the model fails, its quota is used
 * up, or its answer has nothing usable, the week is built by rules from the same
 * form and marked as built without AI.
 */
export const POST = route({ body: weekFormSchema, rateLimit: RATE_LIMITS.aiRoutePerMinute }, async ({ session, body }) => {
  const userId = session.userId;
  const inputs = await loadWeekInputs(userId, session.weekStartDay, session.timezone);
  const blocks = availableBlocks(body.bike);
  const context: WeekContext = {
    form: body,
    routines: inputs.routines,
    weekDays: orderedWeekdays(session.weekStartDay),
    recentWeeklyLoads: inputs.recentWeeklyLoads,
  };

  let proposal: WeekProposal | null = null;
  let modelUsed: string | null = null;
  try {
    const prompt = buildWeekUserPrompt({
      form: body,
      weekDays: context.weekDays,
      profile: inputs.profile,
      history: inputs.history,
      routines: inputs.routines,
      blocks,
    });
    const result = await generateContentWithFallback({
      userId,
      task: "fast",
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      config: createGeminiConfig({
        systemInstruction: WEEK_SYSTEM_INSTRUCTION,
        responseMimeType: "application/json",
        responseSchema: WEEK_RESPONSE_SCHEMA,
        temperature: 0.4,
        maxOutputTokens: 2048,
      }),
    });
    proposal = normalizeWeek(parseModelJson(result.text), context);
    if (proposal) modelUsed = result.modelUsed;
    else console.warn("[training/week/generate] the model's week had nothing usable; built by rules");
  } catch (err) {
    // A rate limit, a used-up quota, no AI on this server or a model error: the rules build the week.
    console.error("[training/week/generate] built by rules:", err instanceof Error ? err.message : err);
  }

  return ok({
    proposal: proposal ?? buildWeekByRules(context),
    modelUsed,
    // What each routine and block is (name, kind, minutes and the facts the hints read), for swaps on the page.
    routines: inputs.routines,
    blocks,
    recentWeeklyLoads: inputs.recentWeeklyLoads,
  });
});
