import {
  CampaignBlockSnapshot,
  EmailBlock,
  EmailBlockType,
  EmailButtonAlign,
  EmailButtonVariant,
  EmailCampaignDto,
  ImageAspectRatio,
  ImageClickAction,
  ImageDisplaySize,
} from "@amcoeur/types";

export const CAMPAIGN_DRAFT_STORAGE_KEY = "amcoeur_email_campaign_draft_v1";

export interface StoredCampaignDraft {
  subject: string;
  targetEmail?: string;
  blocks: CampaignBlockSnapshot[];
  hadLocalImages: boolean;
  savedAt: string;
}

export const createEmptyCampaignDefaults = (): EmailCampaignDto => ({
  subject: "",
  targetEmail: "",
  blocks: [{ type: EmailBlockType.TITLE, content: "" }],
});

/**
 * Checks whether the current composer form contains user-entered content worth persisting.
 */
export const hasMeaningfulDraftContent = (
  campaign: Partial<EmailCampaignDto>,
): boolean => {
  if (campaign.subject?.trim()) {
    return true;
  }
  if (campaign.targetEmail?.trim()) {
    return true;
  }
  const blocks = campaign.blocks ?? [];
  if (blocks.length > 1) {
    return true;
  }
  const first = blocks[0];
  if (!first) {
    return false;
  }
  if (first.type === EmailBlockType.IMAGE) {
    return true;
  }
  if (first.type === EmailBlockType.BUTTON) {
    return Boolean(first.label?.trim() || first.url?.trim());
  }
  return Boolean(first.content?.trim());
};

/**
 * Converts persisted campaign block snapshots (from localStorage or MongoDB history)
 * into React Hook Form `EmailBlock[]` defaults.
 */
export const campaignSnapshotsToFormBlocks = (
  blocks: CampaignBlockSnapshot[],
): EmailBlock[] => {
  if (!Array.isArray(blocks) || blocks.length === 0) {
    return [{ type: EmailBlockType.TITLE, content: "" }];
  }

  return blocks.map((block): EmailBlock => {
    if (block.type === EmailBlockType.IMAGE) {
      const images =
        Array.isArray(block.images) && block.images.length > 0
          ? block.images.slice(0, 3).map((img) => ({
              url: img.url && !img.url.startsWith("blob:") ? img.url : undefined,
              aspectRatio: img.aspectRatio ?? ImageAspectRatio.AUTO,
              displaySize:
                img.displaySize ??
                (typeof img.maxHeight === "number"
                  ? ImageDisplaySize.CUSTOM
                  : ImageDisplaySize.FULL),
              maxHeight: typeof img.maxHeight === "number" ? img.maxHeight : undefined,
              caption: img.caption ?? "",
              clickAction: img.clickAction ?? ImageClickAction.NONE,
              linkUrl: img.linkUrl ?? "",
              showZoomHint: Boolean(img.showZoomHint),
            }))
          : [
              {
                aspectRatio: ImageAspectRatio.AUTO,
                displaySize: ImageDisplaySize.FULL,
                caption: "",
                clickAction: ImageClickAction.NONE,
                linkUrl: "",
                showZoomHint: false,
              },
            ];
      return {
        type: EmailBlockType.IMAGE,
        images,
      };
    }

    if (block.type === EmailBlockType.TEXT) {
      return {
        type: EmailBlockType.TEXT,
        content: block.content ?? "",
      };
    }

    if (block.type === EmailBlockType.BUTTON) {
      return {
        type: EmailBlockType.BUTTON,
        label: block.label ?? "",
        url: block.url ?? "",
        variant: block.variant ?? EmailButtonVariant.PRIMARY,
        align: block.align ?? EmailButtonAlign.CENTER,
      };
    }

    return {
      type: EmailBlockType.TITLE,
      content: block.content ?? "",
    };
  });
};

/**
 * Serializes form state into a localStorage-safe draft snapshot.
 * Local `File` objects and `blob:` preview URLs are stripped and flagged via `hadLocalImages`.
 */
export const serializeCampaignDraft = (
  campaign: Partial<EmailCampaignDto>,
): StoredCampaignDraft => {
  let hadLocalImages = false;
  const blocks: CampaignBlockSnapshot[] = (campaign.blocks ?? []).map(
    (block): CampaignBlockSnapshot => {
      if (block.type === EmailBlockType.IMAGE) {
        return {
          type: EmailBlockType.IMAGE,
          images: (block.images ?? []).map((img) => {
            const isLocalImage =
              Boolean(img.file) || Boolean(img.url?.startsWith("blob:"));
            if (isLocalImage) {
              hadLocalImages = true;
            }
            return {
              ...(img.url && !img.url.startsWith("blob:")
                ? { url: img.url }
                : {}),
              aspectRatio: img.aspectRatio ?? ImageAspectRatio.AUTO,
              ...(img.displaySize ? { displaySize: img.displaySize } : {}),
              ...(typeof img.maxHeight === "number" &&
              !Number.isNaN(img.maxHeight)
                ? { maxHeight: img.maxHeight }
                : {}),
              ...(img.caption !== undefined ? { caption: img.caption } : {}),
              ...(img.clickAction ? { clickAction: img.clickAction } : {}),
              ...(img.linkUrl?.trim() ? { linkUrl: img.linkUrl.trim() } : {}),
              ...(typeof img.showZoomHint === "boolean"
                ? { showZoomHint: img.showZoomHint }
                : {}),
            };
          }),
        };
      }
      if (block.type === EmailBlockType.TEXT) {
        return { type: EmailBlockType.TEXT, content: block.content ?? "" };
      }
      if (block.type === EmailBlockType.BUTTON) {
        return {
          type: EmailBlockType.BUTTON,
          label: block.label ?? "",
          url: block.url ?? "",
          variant: block.variant ?? EmailButtonVariant.PRIMARY,
          align: block.align ?? EmailButtonAlign.CENTER,
        };
      }
      return { type: EmailBlockType.TITLE, content: block.content ?? "" };
    },
  );

  return {
    subject: campaign.subject ?? "",
    targetEmail: campaign.targetEmail ?? "",
    blocks,
    hadLocalImages,
    savedAt: new Date().toISOString(),
  };
};

export const saveCampaignDraft = (
  campaign: Partial<EmailCampaignDto>,
): StoredCampaignDraft | null => {
  try {
    if (!hasMeaningfulDraftContent(campaign)) {
      window.localStorage.removeItem(CAMPAIGN_DRAFT_STORAGE_KEY);
      return null;
    }
    const draft = serializeCampaignDraft(campaign);
    window.localStorage.setItem(
      CAMPAIGN_DRAFT_STORAGE_KEY,
      JSON.stringify(draft),
    );
    return draft;
  } catch {
    return null;
  }
};

export const loadCampaignDraft = (): StoredCampaignDraft | null => {
  try {
    const raw = window.localStorage.getItem(CAMPAIGN_DRAFT_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      !("blocks" in parsed) ||
      !Array.isArray((parsed as { blocks: unknown }).blocks)
    ) {
      window.localStorage.removeItem(CAMPAIGN_DRAFT_STORAGE_KEY);
      return null;
    }
    const record = parsed as Partial<StoredCampaignDraft>;
    return {
      subject: typeof record.subject === "string" ? record.subject : "",
      targetEmail:
        typeof record.targetEmail === "string" ? record.targetEmail : "",
      blocks: record.blocks as CampaignBlockSnapshot[],
      hadLocalImages: Boolean(record.hadLocalImages),
      savedAt:
        typeof record.savedAt === "string"
          ? record.savedAt
          : new Date().toISOString(),
    };
  } catch {
    try {
      window.localStorage.removeItem(CAMPAIGN_DRAFT_STORAGE_KEY);
    } catch {
      // Ignore storage cleanup errors
    }
    return null;
  }
};

export const clearCampaignDraft = (): void => {
  try {
    window.localStorage.removeItem(CAMPAIGN_DRAFT_STORAGE_KEY);
  } catch {
    // Ignore storage cleanup errors
  }
};
