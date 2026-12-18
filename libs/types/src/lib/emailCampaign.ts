import { z } from "zod";

export enum EmailBlockType {
  TITLE = "TITLE",
  TEXT = "TEXT",
  IMAGE = "IMAGE",
}

export enum ImageAspectRatio {
  SQUARE = "1/1",
  PORTRAIT = "4/5",
  LANDSCAPE = "16/9",
  AUTO = "auto",
}

export enum ImageDisplaySize {
  FULL = "full",
  MEDIUM = "medium",
  SMALL = "small",
  CUSTOM = "custom",
}

// Title block
export const emailTitleBlockSchema = z.object({
  type: z.literal(EmailBlockType.TITLE),
  content: z.string().trim().min(1, "Le titre est obligatoire"),
});

// Text block (Markdown)
export const emailTextBlockSchema = z.object({
  type: z.literal(EmailBlockType.TEXT),
  content: z.string().trim().min(1, "Le contenu est obligatoire"),
});

// Image block (1 to 3 images)
export const emailImageBlockSchema = z.object({
  type: z.literal(EmailBlockType.IMAGE),
  images: z.array(z.object({
    url: z.string().optional(),
    file: z.instanceof(File).optional(),
    aspectRatio: z.nativeEnum(ImageAspectRatio).default(ImageAspectRatio.AUTO),
    displaySize: z.nativeEnum(ImageDisplaySize).optional(),
    maxHeight: z.number().positive().optional(),
    caption: z.string().optional(),
  })).min(1, "Au moins une image est requise").max(3, "Maximum 3 images par bloc"),
});

// Discriminated union of email blocks
export const emailBlockSchema = z.discriminatedUnion("type", [
  emailTitleBlockSchema,
  emailTextBlockSchema,
  emailImageBlockSchema,
]);

// Email campaign DTO
export const emailCampaignSchema = z.object({
  subject: z.string().trim().min(1, "L'objet du mail est obligatoire"),
  targetEmail: z
    .union([z.literal(""), z.string().trim().email("Adresse email invalide")])
    .optional(),
  blocks: z.array(emailBlockSchema).min(1, "Le mail doit contenir au moins un bloc"),
});

export type EmailBlock = z.infer<typeof emailBlockSchema>;
export type EmailTitleBlock = z.infer<typeof emailTitleBlockSchema>;
export type EmailTextBlock = z.infer<typeof emailTextBlockSchema>;
export type EmailImageBlock = z.infer<typeof emailImageBlockSchema>;
export type EmailCampaignDto = z.infer<typeof emailCampaignSchema>;
