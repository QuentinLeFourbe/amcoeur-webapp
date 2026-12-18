import { Router } from "express";

import {
  getStoredImage,
  InvalidStorageKeyError,
} from "../services/storageService.js";

const router = Router();

router.get("/:filename", async (req, res) => {
  try {
    const filename = String(req.params.filename || "");
    const image = await getStoredImage(filename);
    if (!image) {
      return res.status(404).send("Image introuvable");
    }

    if (image.etag && req.headers["if-none-match"] === image.etag) {
      image.body.destroy();
      return res.status(304).end();
    }

    res.setHeader("Content-Type", image.contentType);
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    if (image.contentLength !== undefined) {
      res.setHeader("Content-Length", String(image.contentLength));
    }
    if (image.etag) {
      res.setHeader("ETag", image.etag);
    }

    image.body.on("error", (err) => {
      res.locals.logger?.error("Error streaming image:", err);
      if (!res.headersSent) {
        res.status(500).send("Erreur lors de la lecture de l'image");
      } else {
        res.end();
      }
    });

    return image.body.pipe(res);
  } catch (err) {
    res.locals.logger?.error("Error serving image:", err);
    if (err instanceof InvalidStorageKeyError) {
      return res.status(400).send("Nom d'image invalide");
    }
    return res.status(500).send("Erreur lors de la lecture de l'image");
  }
});

export default router;
