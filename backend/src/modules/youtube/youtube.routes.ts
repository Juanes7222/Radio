import { Router, type Request, type Response } from "express";
import { logger } from "../../shared/logger/logger";

const router = Router();

// YouTube verifies the subscription with a GET that includes hub.challenge
router.get("/webhook", (req: Request, res: Response) => {
  const challenge = req.query["hub.challenge"];
  const mode = req.query["hub.mode"];

  if ((mode === "subscribe" || mode === "unsubscribe") && typeof challenge === "string" && challenge.length <= 256 && challenge) {
    logger.info("YouTubeRouter", "Webhook verification successful");
    res.status(200).type("text/plain").send(challenge);
    return;
  }

  res.status(400).send("Invalid verification request");
});

router.post("/webhook", (_req, res) => {
  // Keep acknowledging existing leases. Only the Data API poller can enqueue videos.
  res.status(200).type("text/plain").send("OK");
});

export default router;
