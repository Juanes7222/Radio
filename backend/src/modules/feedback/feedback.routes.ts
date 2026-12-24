import { Router, type Request, type Response } from "express";
import { logger } from "../../shared/logger/logger";
import { createFeedback } from "./feedback.service";
import { validateFeedbackSubmission } from "./feedback.validation";

const router = Router();

/**
 * POST /api/feedback
 * Public, no auth. A listener writes an opinion, a suggestion, a question or a
 * problem report. The name and the contact are optional: writing is allowed
 * without giving any data, which is the promise the page makes in its copy.
 */
router.post("/", async (req: Request, res: Response) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const validation = validateFeedbackSubmission(body);

  if (!validation.ok) {
    res.status(400).json({ error: validation.error });
    return;
  }

  try {
    const entry = await createFeedback(validation.data);

    res.setHeader("Cache-Control", "no-store");
    res.status(201).json({
      id: entry.id,
      deletionCode: entry.deletionCode,
      categoria: entry.categoria,
      createdAt: entry.createdAt,
    });
  } catch {
    logger.error("FeedbackRoutes", "Error creating feedback message");
    res.status(500).json({ error: "Error al guardar el mensaje" });
  }
});

export default router;
