import { z } from "zod";

// refine() checks run here but stay out of the JSON schema sent to the provider.
export const questionSchema = z.object({
  question: z.string().refine((q) => q.trim() !== "" && q.trim().split(/\s+/).length < 60, "under 60 words"),
  expected_points: z.array(z.string()),
});

export const scoreSchema = z.object({
  score: z.number().refine((n) => Number.isInteger(n) && n >= 1 && n <= 5, "1 to 5"),
  covered: z.array(z.string()),
  missed: z.array(z.string()),
  feedback: z.string(),
  better_answer: z.string(),
});

export const reportSchema = z.object({
  strengths: z.array(z.string()),
  gaps: z.array(z.string()),
  plan: z.array(z.object({ day: z.number(), tasks: z.array(z.string()) })),
  skipped_answers: z.array(z.object({ number: z.number(), better_answer: z.string() })),
});

export type Feedback = z.infer<typeof scoreSchema>;
