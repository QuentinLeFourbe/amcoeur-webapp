import { Router } from "express";

import {
  handleGoogleCallback,
  handleMicrosoftLogin,
  logoutSession,
  startGoogleLogin,
} from "../controllers/auth.js";

const router = Router();

router.get("/google/url", startGoogleLogin);
router.post("/google/callback", handleGoogleCallback);
router.post("/microsoft", handleMicrosoftLogin);
router.post("/logout", logoutSession);

export default router;
