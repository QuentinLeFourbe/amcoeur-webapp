import { Router } from "express";

import {
  handleOAuthCallback,
  logoutSession,
  startOAuthLogin,
} from "../controllers/auth.js";

const router = Router();

router.get("/:provider/url", startOAuthLogin);
router.post("/callback", handleOAuthCallback);
router.post("/logout", logoutSession);

export default router;
