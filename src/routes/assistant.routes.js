import { Router } from "express";
import { aiLimiter } from "../middleware/rateLimiter.js";
import {
  chat,
  getStarters,
} from "../controllers/assistant/assistant.controller.js";

const router = Router();

// Public: guests can ask too. The AI key never leaves the server, and the limiter stops abuse.
router.get("/starters", getStarters);
router.post("/chat", aiLimiter, chat);

export default router;
