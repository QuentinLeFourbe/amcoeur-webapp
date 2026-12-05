import type { User as UserType, UserServerData } from "@amcoeur/types";

import User from "../models/user.js";
import { sendEmail } from "../services/mailService.js";
import { checkUserPermissions } from "../utils/user.js";
import type { OAuthUserClaims } from "./oauthService.js";
import {
  deleteAllUserSessions,
  invalidateCachedUser,
} from "./redisService.js";

export const sendAccountNotificationEmail = async (
  user: Pick<UserType, "fullname" | "email">,
  isActive: boolean,
  isAdmin: boolean,
) => {
  const mailOptions = {
    to: process.env.ADMIN_EMAIL,
    subject: `Amcoeur - Nouvel utilisateur à valider: ${user.fullname}`,
    text: `Un nouvel utilisateur sans accès à essayé de se connecter:\nNom: ${user.fullname}\nEmail: ${user.email}\nUtilisateur actif: ${isActive}\nAdmin: ${isAdmin}`,
  };
  await sendEmail(mailOptions);
};

export const getOrCreateMsUser = async (claims: OAuthUserClaims) => {
  const microsoftId = claims.oid || claims.sub;
  let user = await User.findOne({ microsoftId });

  if (
    process.env.ADMIN_MS_ID &&
    user?.microsoftId === process.env.ADMIN_MS_ID &&
    (!checkUserPermissions(user as UserServerData, ["admin"]) ||
      checkUserPermissions(user as UserServerData, ["inactive"]))
  ) {
    user = await User.findByIdAndUpdate(
      user._id,
      { permissions: ["admin"] },
      { new: true },
    );
  }

  if (!user) {
    user = await createUser({
      microsoftId,
      email: claims.email,
      fullname: claims.name,
    });
  }

  return user;
};

export const getOrCreateGoogleUser = async (claims: OAuthUserClaims) => {
  const { sub } = claims;
  let user = await User.findOne({ googleId: sub });

  if (!user) {
    user = await createUser({
      googleId: sub,
      email: claims.email,
      fullname: claims.name,
    });
  }

  return user;
};

export const updateDbUser = async (userId: string, user: Partial<UserServerData>) => {
  const updatedUser = await User.findOneAndUpdate({ _id: userId }, user, {
    new: true,
  });
  if (updatedUser) {
    await invalidateCachedUser(updatedUser._id.toString());
  }
  return updatedUser;
};

export const createUser = async (
  user: Pick<
    UserType,
    "microsoftId" | "googleId" | "facebookId" | "fullname" | "email"
  >,
) => {
  const dbUser = new User();
  dbUser.fullname = user.fullname || "";
  dbUser.facebookId = user.facebookId || "";
  dbUser.microsoftId = user.microsoftId || "";
  dbUser.googleId = user.googleId || "";
  dbUser.email = user.email || "";

  if (process.env.ADMIN_MS_ID && user.microsoftId === process.env.ADMIN_MS_ID) {
    dbUser.permissions = ["admin"];
  } else {
    dbUser.permissions = ["inactive"];
  }
  await dbUser.save();

  sendAccountNotificationEmail(
    { fullname: dbUser.fullname, email: dbUser.email },
    !checkUserPermissions(dbUser, ["inactive"]),
    checkUserPermissions(dbUser, ["admin"]),
  );

  return dbUser;
};

export const deleteDbUser = async (id: string) => {
  const deletedUser = await User.findOneAndDelete({ _id: id });
  if (deletedUser) {
    const userId = deletedUser._id.toString();
    await invalidateCachedUser(userId);
    await deleteAllUserSessions(userId);
  }
  return deletedUser;
};
