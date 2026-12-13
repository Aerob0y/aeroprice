/**
 * Contract: the question log (STO-QLOG-001 to 003). A reader attaches a question to a chart, and an answer later; the
 * log is kept in the save file and can go in a share file, and exports as a consultation log. Browser-only: nothing
 * is sent anywhere.
 */
import { z } from "zod";

export const Question = z.object({
  id: z.string().min(1),
  /** Which chart it is about: a story step's tab ("st:prices:2") or a Key chart's id. */
  chart: z.string().min(1),
  /** The chart's name as the reader saw it ("Prices: Per passenger"). */
  chartTitle: z.string(),
  /** The version shown when it was asked, if any. */
  version: z.string().optional(),
  question: z.string().min(1),
  /** Who asked (as they typed it). */
  askedBy: z.string(),
  /** The day it was asked, YYYY-MM-DD. */
  askedOn: z.string(),
  answer: z.string().optional(),
  answeredBy: z.string().optional(),
  answeredOn: z.string().optional(),
});
export type Question = z.infer<typeof Question>;
