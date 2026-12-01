import { z } from "zod";
import { GUIDE_STEP_IDS, GUIDE_VISIT_STEP_IDS, type GuideStepId } from "@/lib/guide/steps";

const UNKNOWN_STEP = "Unknown guide step";

export const guideStepId = z.enum(GUIDE_STEP_IDS, { error: UNKNOWN_STEP });

const visitStepId = guideStepId.refine(
  (id: GuideStepId) => GUIDE_VISIT_STEP_IDS.includes(id),
  "Only a step that is done by opening a screen can be reported as visited"
);

/**
 * PATCH /api/guide: exactly one of
 *   { visit: id }   a visit step's screen was opened
 *   { skip: id }    skip a step
 *   { unskip: id }  undo a skip
 *   { hidden: bool } hide or show the guide
 */
export const guidePatchSchema = z
  .object({
    visit: visitStepId.optional(),
    skip: guideStepId.optional(),
    unskip: guideStepId.optional(),
    hidden: z.boolean().optional(),
  })
  .strict()
  .refine(
    (value) => Object.values(value).filter((v) => v !== undefined).length === 1,
    "Send exactly one of visit, skip, unskip or hidden"
  );

export type GuidePatch = z.infer<typeof guidePatchSchema>;
