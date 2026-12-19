import asyncHandler from "../../utils/asyncHandler.js";
import sendResponse from "../../utils/sendResponse.js";
import { chatWithAssistant } from "../../services/assistant.service.js";
import { chatSchema } from "../../validators/assistant.validator.js";
import { STARTER_PROMPTS } from "../../constants/assistantKnowledge.js";

export const chat = asyncHandler(async (req, res) => {
  const { message, history } = chatSchema.parse(req.body ?? {});
  const data = await chatWithAssistant({ message, history });

  return sendResponse(res, { message: "Assistant replied", data });
});

// Suggested questions for the chat window's empty state
export const getStarters = (req, res) =>
  sendResponse(res, {
    message: "Starter prompts fetched",
    data: { prompts: STARTER_PROMPTS },
  });
