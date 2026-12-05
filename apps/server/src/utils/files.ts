import type {
  PageComponent,
  PageComponentWithImage,
  PageDataServer,
} from "@amcoeur/types";

import { deleteStoredImage } from "../services/storageService.js";

/**
 * Deletes the uploaded image from storage (S3/Tigris or local fallback).
 * @param imageUrl - The URL of the image to be deleted (e.g. /api/images/filename.jpg).
 * @throws Error if no imageUrl is provided.
 */
export const deleteUploadedImage = async (imageUrl: string) => {
  if (!imageUrl) {
    throw new Error("Missing param imageUrl");
  }
  await deleteStoredImage(imageUrl);
};

export const deletePageImages = async (page: PageDataServer) => {
  if (!page?.components) {
    return;
  }
  const deletions: Promise<void>[] = [];
  page.components.forEach((component: PageComponent) => {
    if ("imageUrl" in component && component.imageUrl) {
      deletions.push(deleteUploadedImage(component.imageUrl));
    }
  });
  await Promise.allSettled(deletions);
};

/**
 * Deletes old images that are no longer used in the new page.
 * @param oldPage - The old page data.
 * @param newPage - The new page data.
 */
export const deleteOldImages = async (
  oldPage: PageDataServer | null | undefined,
  newPage: PageDataServer | null | undefined,
) => {
  if (!oldPage || !newPage) {
    return;
  }
  const deletions: Promise<void>[] = [];
  oldPage.components.forEach((component: PageComponent) => {
    if ("imageUrl" in component) {
      if (
        !newPage.components.some(
          (c: PageComponent) =>
            (c as PageComponentWithImage).imageUrl === component.imageUrl,
        )
      ) {
        if (component.imageUrl) {
          deletions.push(deleteUploadedImage(component.imageUrl));
        }
      }
    }
  });
  await Promise.allSettled(deletions);
};
