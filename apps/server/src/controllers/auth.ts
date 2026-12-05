import type { UserClientData, UserServerData } from "@amcoeur/types";
import type { CookieOptions, Request, Response } from "express";

import {
  createGoogleAuthorizationUrl,
  exchangeGoogleAuthorizationCode,
  getAllowedBackofficeOrigins,
  verifyMicrosoftIdToken,
} from "../services/oauthService.js";
import {
  cacheUser,
  createSession,
  deleteSession,
  OAUTH_STATE_TTL_SECONDS,
  type OAuthProvider,
  SESSION_TTL_SECONDS,
} from "../services/redisService.js";
import {
  getOrCreateGoogleUser,
  getOrCreateMsUser,
} from "../services/userService.js";

export const SESSION_COOKIE_NAME = "amcoeur_session";
export const OAUTH_STATE_COOKIE_NAME = "amcoeur_oauth_state";

const isSecureCookie = () => process.env.NODE_ENV !== "development";

export const getSessionCookieOptions = (): CookieOptions => ({
  httpOnly: true,
  secure: isSecureCookie(),
  sameSite: "lax",
  path: "/",
  maxAge: SESSION_TTL_SECONDS * 1000,
});

const getOAuthStateCookieOptions = (): CookieOptions => ({
  httpOnly: true,
  secure: isSecureCookie(),
  sameSite: "lax",
  path: "/",
  maxAge: OAUTH_STATE_TTL_SECONDS * 1000,
});

const getClearCookieOptions = (): CookieOptions => ({
  httpOnly: true,
  secure: isSecureCookie(),
  sameSite: "lax",
  path: "/",
});

const issueUserSession = async (
  res: Response,
  user: UserServerData,
  provider: OAuthProvider,
): Promise<UserClientData> => {
  const userId = user._id.toString();
  await cacheUser(user);
  const sessionId = await createSession(userId, provider);

  res.cookie(SESSION_COOKIE_NAME, sessionId, getSessionCookieOptions());

  return {
    _id: userId,
    fullname: user.fullname,
    email: user.email,
    permissions: user.permissions,
  };
};

export const startGoogleLogin = async (req: Request, res: Response) => {
  try {
    const requestedRedirectUri =
      typeof req.query.redirectUri === "string" && req.query.redirectUri
        ? req.query.redirectUri
        : `${getAllowedBackofficeOrigins()[0]}/login/redirect`;

    const { url, state } =
      await createGoogleAuthorizationUrl(requestedRedirectUri);

    res.cookie(OAUTH_STATE_COOKIE_NAME, state, getOAuthStateCookieOptions());
    return res.status(200).json({ url });
  } catch (err) {
    res.locals.logger?.error(err);
    return res.status(400).json({
      message: "Impossible d'initialiser la connexion Google.",
    });
  }
};

export const handleGoogleCallback = async (req: Request, res: Response) => {
  const cookieState = req.cookies?.[OAUTH_STATE_COOKIE_NAME] as
    | string
    | undefined;
  res.clearCookie(OAUTH_STATE_COOKIE_NAME, getClearCookieOptions());

  try {
    const { callbackUrl } = req.body as { callbackUrl?: string };
    if (!callbackUrl || typeof callbackUrl !== "string") {
      return res.status(400).json({ message: "URL de callback manquante." });
    }

    const claims = await exchangeGoogleAuthorizationCode(
      callbackUrl,
      cookieState,
    );
    const user = await getOrCreateGoogleUser(claims);

    if (!user) {
      return res
        .status(500)
        .json({ message: "Impossible de récupérer le compte utilisateur." });
    }

    const clientUser = await issueUserSession(
      res,
      user as UserServerData,
      "google",
    );
    return res.status(200).json({ user: clientUser });
  } catch (err) {
    res.locals.logger?.error(err);
    return res.status(401).json({
      message: "Échec de l'authentification Google.",
    });
  }
};

export const handleMicrosoftLogin = async (req: Request, res: Response) => {
  try {
    const { idToken } = req.body as { idToken?: string };
    if (!idToken || typeof idToken !== "string") {
      return res.status(400).json({ message: "Jeton Microsoft manquant." });
    }

    const claims = await verifyMicrosoftIdToken(idToken);
    const user = await getOrCreateMsUser(claims);

    if (!user) {
      return res
        .status(500)
        .json({ message: "Impossible de récupérer le compte utilisateur." });
    }

    const clientUser = await issueUserSession(
      res,
      user as UserServerData,
      "microsoft",
    );
    return res.status(200).json({ user: clientUser });
  } catch (err) {
    res.locals.logger?.error(err);
    return res.status(401).json({
      message: "Échec de l'authentification Microsoft.",
    });
  }
};

export const logoutSession = async (req: Request, res: Response) => {
  try {
    const sessionId = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    if (sessionId) {
      await deleteSession(sessionId);
    }
    res.clearCookie(SESSION_COOKIE_NAME, getClearCookieOptions());
    return res.status(200).json({ message: "User Logged Out" });
  } catch (err) {
    res.locals.logger?.error(err);
    return res.status(500).json({
      message: "Une erreur s'est produite lors de la déconnexion.",
    });
  }
};
