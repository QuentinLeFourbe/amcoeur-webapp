import type { ContactFormData } from "@amcoeur/types";
import type { Request, Response } from "express";

import Unsubscribe from "../models/unsubscribe.js";
import { removeFromMailingList } from "../services/mailingListService.js";
import { sendEmail } from "../services/mailService.js";

/**
 * Send an email to the contact email address
 * @param req
 * @param res
 */
export const sendContactEmail = async (req: Request, res: Response) => {
  try {
    const { name, firstname, email, phone, city, zipCode, message } =
      req.body as ContactFormData;
    const mailOptions = {
      to: process.env.CONTACT_EMAIL,
      subject: `Demande de contact: ${name} ${firstname}`,
      text:
        `Nom: ${name}\n` +
        `Prénom: ${firstname}\n` +
        `Email: ${email}\n` +
        `Téléphone: ${phone}\n` +
        `Ville: ${city}\n` +
        `Code Postal: ${zipCode}\n\n` +
        `Message: \n${message}`,
    };
    const mailOptionsToSender = {
      to: email,
      subject: `Votre demande de contact a bien été prise en compte`,
      text:
        `Bonjour,\nVotre demande de contact a bien été prise en compte. Nous vous contacterons dans les plus bref délais.\n\n` +
        `Votre message: \n${message}`,
    };
    await sendEmail(mailOptions);
    await sendEmail(mailOptionsToSender);
    res.status(200).send("Email envoyé !");
  } catch (err) {
    res.locals.logger.error(err);
    res.status(500).send(`Erreur lors de l'envoi de l'e-mail : ${err}`);
  }
};

export const unsubscribeEmail = async (req: Request, res: Response) => {
  try {
    const rawEmail = typeof req.body?.email === "string" ? req.body.email : "";
    const email = rawEmail.toLowerCase().trim();
    if (!email) {
      return res.status(400).json({ error: "Bad request" });
    }

    const domain = "amcoeur.org";
    const mailingList = process.env.OVH_MAILING_LIST || "amcoeur";

    // Enregistrer la désinscription en base avant OVH pour ne jamais perdre l'opt-out RGPD
    await Unsubscribe.findOneAndUpdate(
      { email },
      {
        $set: {
          unsubscribedAt: new Date(),
          sentToAdmin: false,
        },
      },
      { upsert: true },
    );

    try {
      await removeFromMailingList(domain, mailingList, email);
    } catch (ovhErr) {
      // L'opt-out est déjà persisté en base ; la prochaine synchro/purge nettoiera OVH
      res.locals.logger.error(
        `Désinscription enregistrée en base mais échec de suppression OVH pour ${email}`,
        ovhErr,
      );
    }

    return res.status(200).send("Email removed");
  } catch (err) {
    res.locals.logger.error(err);
    return res.status(500).send(`Erreur while unsubscribing email`);
  }
};
