import {
  EmailBlockType,
  EmailButtonAlign,
  EmailButtonVariant,
  ImageAspectRatio,
  ImageDisplaySize,
} from "@amcoeur/types";
import { beforeEach, describe, expect, it } from "vitest";

import {
  CAMPAIGN_DRAFT_STORAGE_KEY,
  campaignSnapshotsToFormBlocks,
  clearCampaignDraft,
  hasMeaningfulDraftContent,
  loadCampaignDraft,
  saveCampaignDraft,
  serializeCampaignDraft,
} from "../campaignDraft";

describe("campaignDraft utils", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("does not persist an empty composer", () => {
    const saved = saveCampaignDraft({
      subject: "",
      blocks: [{ type: EmailBlockType.TITLE, content: "" }],
    });

    expect(saved).toBeNull();
    expect(window.localStorage.getItem(CAMPAIGN_DRAFT_STORAGE_KEY)).toBeNull();
    expect(
      hasMeaningfulDraftContent({
        subject: "",
        blocks: [{ type: EmailBlockType.TITLE, content: "  " }],
      }),
    ).toBe(false);
  });

  it("saves and reloads subject, target and text/title blocks", () => {
    saveCampaignDraft({
      subject: "Newsletter",
      targetEmail: "test@example.com",
      blocks: [
        { type: EmailBlockType.TITLE, content: "Titre" },
        { type: EmailBlockType.TEXT, content: "Corps" },
      ],
    });

    const draft = loadCampaignDraft();
    expect(draft).toMatchObject({
      subject: "Newsletter",
      targetEmail: "test@example.com",
      hadLocalImages: false,
      blocks: [
        { type: EmailBlockType.TITLE, content: "Titre" },
        { type: EmailBlockType.TEXT, content: "Corps" },
      ],
    });
  });

  it("strips blob URLs and File blobs but flags local images", () => {
    const file = new File(["x"], "photo.jpg", { type: "image/jpeg" });
    const draft = serializeCampaignDraft({
      subject: "Photos",
      blocks: [
        {
          type: EmailBlockType.IMAGE,
          images: [
            {
              url: "blob:http://localhost/preview",
              file,
              aspectRatio: ImageAspectRatio.AUTO,
              displaySize: ImageDisplaySize.CUSTOM,
              maxHeight: 250,
              caption: "Chat",
            },
            {
              url: "https://api.amcoeur.org/images/a.jpg",
              aspectRatio: ImageAspectRatio.AUTO,
              displaySize: ImageDisplaySize.FULL,
            },
          ],
        },
      ],
    });

    expect(draft.hadLocalImages).toBe(true);
    expect(JSON.stringify(draft)).not.toContain("blob:");
    expect(draft.blocks[0]).toEqual({
      type: EmailBlockType.IMAGE,
      images: [
        {
          aspectRatio: ImageAspectRatio.AUTO,
          displaySize: ImageDisplaySize.CUSTOM,
          maxHeight: 250,
          caption: "Chat",
        },
        {
          url: "https://api.amcoeur.org/images/a.jpg",
          aspectRatio: ImageAspectRatio.AUTO,
          displaySize: ImageDisplaySize.FULL,
        },
      ],
    });
  });

  it("ignores and cleans up corrupted drafts", () => {
    window.localStorage.setItem(CAMPAIGN_DRAFT_STORAGE_KEY, "{not-json");

    expect(loadCampaignDraft()).toBeNull();
    expect(window.localStorage.getItem(CAMPAIGN_DRAFT_STORAGE_KEY)).toBeNull();
  });

  it("clears the draft", () => {
    saveCampaignDraft({
      subject: "To discard",
      blocks: [{ type: EmailBlockType.TITLE, content: "x" }],
    });
    clearCampaignDraft();

    expect(loadCampaignDraft()).toBeNull();
  });

  it("rebuilds form blocks with sane image defaults", () => {
    const blocks = campaignSnapshotsToFormBlocks([
      {
        type: EmailBlockType.IMAGE,
        images: [
          { url: "blob:http://localhost/x" },
          {
            url: "https://a/b.jpg",
            maxHeight: 280,
          },
        ],
      },
    ]);

    expect(blocks).toEqual([
      {
        type: EmailBlockType.IMAGE,
        images: [
          {
            url: undefined,
            aspectRatio: ImageAspectRatio.AUTO,
            displaySize: ImageDisplaySize.FULL,
            maxHeight: undefined,
            caption: "",
          },
          {
            url: "https://a/b.jpg",
            aspectRatio: ImageAspectRatio.AUTO,
            displaySize: ImageDisplaySize.CUSTOM,
            maxHeight: 280,
            caption: "",
          },
        ],
      },
    ]);
    expect(campaignSnapshotsToFormBlocks([])).toEqual([
      { type: EmailBlockType.TITLE, content: "" },
    ]);

    const serialized = serializeCampaignDraft({
      subject: "Poster",
      blocks,
    });
    expect(serialized.blocks[0]).toEqual({
      type: EmailBlockType.IMAGE,
      images: [
        {
          aspectRatio: ImageAspectRatio.AUTO,
          displaySize: ImageDisplaySize.FULL,
          caption: "",
        },
        {
          url: "https://a/b.jpg",
          aspectRatio: ImageAspectRatio.AUTO,
          displaySize: ImageDisplaySize.CUSTOM,
          maxHeight: 280,
          caption: "",
        },
      ],
    });
  });

  it("serializes and restores CTA button blocks cleanly", () => {
    const draft = serializeCampaignDraft({
      subject: "Soutien",
      blocks: [
        {
          type: EmailBlockType.BUTTON,
          label: "Faire un don",
          url: "https://amcoeur.org/don",
          variant: EmailButtonVariant.SECONDARY,
          align: EmailButtonAlign.LEFT,
        },
      ],
    });

    expect(draft.hadLocalImages).toBe(false);
    expect(draft.blocks).toEqual([
      {
        type: EmailBlockType.BUTTON,
        label: "Faire un don",
        url: "https://amcoeur.org/don",
        variant: EmailButtonVariant.SECONDARY,
        align: EmailButtonAlign.LEFT,
      },
    ]);

    expect(campaignSnapshotsToFormBlocks(draft.blocks)).toEqual([
      {
        type: EmailBlockType.BUTTON,
        label: "Faire un don",
        url: "https://amcoeur.org/don",
        variant: EmailButtonVariant.SECONDARY,
        align: EmailButtonAlign.LEFT,
      },
    ]);
  });

  it("persists preheader, counts preheader-only edits as meaningful, and handles legacy drafts", () => {
    expect(
      hasMeaningfulDraftContent({
        subject: "",
        preheader: "Complément d'aperçu",
        blocks: [{ type: EmailBlockType.TITLE, content: "" }],
      }),
    ).toBe(true);

    saveCampaignDraft({
      subject: "Newsletter",
      preheader: "Résumé rapide des adoptions du mois",
      blocks: [{ type: EmailBlockType.TITLE, content: "Bonjour" }],
    });
    expect(loadCampaignDraft()?.preheader).toBe(
      "Résumé rapide des adoptions du mois",
    );

    window.localStorage.setItem(
      CAMPAIGN_DRAFT_STORAGE_KEY,
      JSON.stringify({
        subject: "Ancien brouillon",
        blocks: [{ type: EmailBlockType.TITLE, content: "Salut" }],
        hadLocalImages: false,
        savedAt: "2026-12-01T10:00:00.000Z",
      }),
    );
    const legacyDraft = loadCampaignDraft();
    expect(legacyDraft?.subject).toBe("Ancien brouillon");
    expect(legacyDraft?.preheader).toBeUndefined();
  });
});
