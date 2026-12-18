import {
  contactEmailPayloadSchema,
  unsubscribeEmailPayloadSchema,
} from "@amcoeur/types";
import type { Request, Response } from "express";

import Unsubscribe from "../models/unsubscribe.js";
import { removeFromMailingList } from "../services/mailingListService.js";
import { sendEmail } from "../services/mailService.js";

/**
 * Validates and forwards a visitor contact form submission to the association inbox,
 * then sends a confirmation copy to the visitor.
 */
export const sendContactEmail = async (req: Request, res: Response) => {
  try {
    const parsed = contactEmailPayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        message:
          parsed.error.issues[0]?.message || "Données de contact invalides",
        issues: parsed.error.issues,
      });
    }

    const { name, firstname, email, phone, city, zipCode, message } =
      parsed.data;

    const contactInbox = process.env.CONTACT_EMAIL;
    const mailOptions = {
      to: contactInbox,
      replyTo: email,
      subject: `Demande de contact: ${name} ${firstname}`,
      text:
        `Nom: ${name}\n` +
        `Prénom: ${firstname}\n` +
        `Email: ${email}\n` +
        `Téléphone: ${phone ?? "Non renseigné"}\n` +
        `Ville: ${city}\n` +
        `Code Postal: ${zipCode}\n\n` +
        `Message: \n${message}`,
    };
    const mailOptionsToSender = {
      to: email,
      ...(contactInbox ? { replyTo: contactInbox } : {}),
      subject: `Votre demande de contact a bien été prise en compte`,
      text:
        `Bonjour,\nVotre demande de contact a bien été prise en compte. Nous vous contacterons dans les plus bref délais.\n\n` +
        `Votre message: \n${message}`,
    };

    await sendEmail(mailOptions);
    await sendEmail(mailOptionsToSender);
    return res.status(200).send("Email envoyé !");
  } catch (err) {
    res.locals.logger?.error(err);
    return res.status(500).send(`Erreur lors de l'envoi de l'e-mail : ${err}`);
  }
};

/**
 * Records an unsubscribe request in MongoDB before attempting OVH removal
 * so GDPR opt-outs are never lost if OVH is temporarily unreachable.
 */
export const unsubscribeEmail = async (req: Request, res: Response) => {
  try {
    const parsed = unsubscribeEmailPayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || "Bad request",
      });
    }

    const email = parsed.data.email.toLowerCase().trim();
    const domain = "amcoeur.org";
    const mailingList = process.env.OVH_MAILING_LIST || "amcoeur";

    // Persist opt-out in MongoDB first so the GDPR opt-out is never lost
    await Unsubscribe.findOneAndUpdate(
      { email },
      {
        $set: {
          unsubscribedAt: new Date(),
        },
      },
      { upsert: true },
    );

    try {
      await removeFromMailingList(domain, mailingList, email);
    } catch (ovhErr) {
      // Opt-out is already persisted locally; next sync/purge will clean up OVH
      res.locals.logger?.error(
        `Unsubscribe saved locally but OVH removal failed for ${email}`,
        ovhErr,
      );
    }

    return res.status(200).send("Email removed");
  } catch (err) {
    res.locals.logger?.error(err);
    return res.status(500).send("Error while unsubscribing email");
  }
};
