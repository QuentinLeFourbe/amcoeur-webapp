import type { UserClientData, UserServerData } from "@amcoeur/types";
import type { CookieOptions, Request, Response } from "express";

import {
  createAuthorizationUrl,
  exchangeAuthorizationCode,
  getAllowedBackofficeOrigins,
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

const isValidProvider = (value: unknown): value is OAuthProvider =>
  value === "google" || value === "microsoft";

export const startOAuthLogin = async (req: Request, res: Response) => {
  try {
    const { provider } = req.params;
    if (!isValidProvider(provider)) {
      return res.status(400).json({ message: "Fournisseur OAuth invalide." });
    }

    const requestedRedirectUri =
      typeof req.query.redirectUri === "string" && req.query.redirectUri
        ? req.query.redirectUri
        : `${getAllowedBackofficeOrigins()[0]}/login/redirect`;

    const { url, state } = await createAuthorizationUrl(
      provider,
      requestedRedirectUri,
    );

    res.cookie(OAUTH_STATE_COOKIE_NAME, state, getOAuthStateCookieOptions());
    return res.status(200).json({ url });
  } catch (err) {
    res.locals.logger?.error(err);
    return res.status(400).json({
      message: "Impossible d'initialiser la connexion OAuth.",
    });
  }
};

export const handleOAuthCallback = async (req: Request, res: Response) => {
  const cookieState = req.cookies?.[OAUTH_STATE_COOKIE_NAME] as
    | string
    | undefined;
  res.clearCookie(OAUTH_STATE_COOKIE_NAME, getClearCookieOptions());

  try {
    const { callbackUrl } = req.body as { callbackUrl?: string };
    if (!callbackUrl || typeof callbackUrl !== "string") {
      return res.status(400).json({ message: "URL de callback manquante." });
    }

    const { provider, claims } = await exchangeAuthorizationCode(
      callbackUrl,
      cookieState,
    );

    const user =
      provider === "microsoft"
        ? await getOrCreateMsUser(claims)
        : await getOrCreateGoogleUser(claims);

    if (!user) {
      return res
        .status(500)
        .json({ message: "Impossible de récupérer le compte utilisateur." });
    }

    const userData = user as UserServerData;
    const userId = userData._id.toString();

    await cacheUser(userData);
    const sessionId = await createSession(userId, provider);

    res.cookie(SESSION_COOKIE_NAME, sessionId, getSessionCookieOptions());

    const clientUser: UserClientData = {
      _id: userId,
      fullname: userData.fullname,
      email: userData.email,
      permissions: userData.permissions,
    };

    return res.status(200).json({ user: clientUser });
  } catch (err) {
    res.locals.logger?.error(err);
    return res.status(401).json({
      message: "Échec de l'authentification OAuth.",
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
