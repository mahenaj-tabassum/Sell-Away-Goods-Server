import { z } from "zod";

// Remove control characters so odd input cannot break prompts or logs
const clean = (value) => value.replace(/[\u0000-\u001f\u007f]/g, " ").trim();

export const chatSchema = z.object({
  message: z
    .string({ error: "Message is required" })
    .trim()
    .min(1, "Please type a message")
    .max(500, "Message is too long (max 500 characters)")
    .transform(clean),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().min(1).max(1500).transform(clean),
      }),
    )
    .max(10, "Conversation history is too long")
    .default([]),
});
