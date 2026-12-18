import "../../../i18n";

import {
  EmailBlockType,
  EmailButtonAlign,
  EmailButtonVariant,
  ImageClickAction,
  ImageDisplaySize,
} from "@amcoeur/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import * as contactApi from "../../api/contact";
import CreateCampaign from "../CreateCampaign";

vi.mock("../../api/contact", () => ({
  getMailingListStats: vi.fn(),
  sendEmailCampaign: vi.fn(),
}));

const renderComposer = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/emailing/composer"]}>
        <CreateCampaign />
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

describe("CreateCampaign", () => {
  let blobCounter = 0;
  let createObjectUrlSpy: ReturnType<typeof vi.spyOn>;
  let revokeObjectUrlSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    blobCounter = 0;

    if (!URL.createObjectURL) {
      Object.defineProperty(URL, "createObjectURL", {
        writable: true,
        configurable: true,
        value: () => "",
      });
    }
    if (!URL.revokeObjectURL) {
      Object.defineProperty(URL, "revokeObjectURL", {
        writable: true,
        configurable: true,
        value: () => undefined,
      });
    }

    createObjectUrlSpy = vi
      .spyOn(URL, "createObjectURL")
      .mockImplementation(() => {
        blobCounter += 1;
        return `blob:http://localhost/mock-${blobCounter}`;
      });
    revokeObjectUrlSpy = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => undefined);

    vi.mocked(contactApi.getMailingListStats).mockResolvedValue({
      ovh: { count: 42, name: "amcoeur", emails: [], fetchedAt: "2026-12-18T10:00:00.000Z" },
      db: { contactsCount: 42, unsubscribesCount: 0 },
      audit: {
        ovhCount: 42,
        contactsCount: 42,
        unsubscribesCount: 0,
        unsubscribedInOvh: [],
        ovhOnlyCount: 0,
        pendingToOvhCount: 0,
        syncedCount: 42,
        fetchedAt: "2026-12-18T10:00:00.000Z",
      },
    });
    vi.mocked(contactApi.sendEmailCampaign).mockResolvedValue({
      message: "ok",
      target: "amcoeur@amcoeur.org",
      isTest: false,
      campaignId: "camp-1",
    });
  });

  afterEach(() => {
    createObjectUrlSpy.mockRestore();
    revokeObjectUrlSpy.mockRestore();
  });

  it("updates nested image url and keeps the File attached without resetting the form", async () => {
    const { container } = renderComposer();

    const subjectInput = container.querySelector<HTMLInputElement>(
      'input[name="subject"]',
    );
    expect(subjectInput).not.toBeNull();
    fireEvent.change(subjectInput!, {
      target: { value: "Campagne images" },
    });

    // createEmptyCampaignDefaults() starts with a TITLE block at blocks[0]
    const titleInput = container.querySelector<HTMLInputElement>(
      'input[name="blocks.0.content"]',
    );
    expect(titleInput).not.toBeNull();
    fireEvent.change(titleInput!, {
      target: { value: "Titre de test" },
    });

    fireEvent.click(screen.getByRole("button", { name: /^Images$/i }));

    expect(screen.getByText("Affiche (pleine largeur)")).toBeTruthy();
    expect(
      container.querySelector('input[name="blocks.1.images.0.maxHeight"]'),
    ).toBeNull();

    const fileInputs = container.querySelectorAll<HTMLInputElement>(
      'input[type="file"]',
    );
    expect(fileInputs).toHaveLength(1);

    const firstFile = new File(["img-1"], "chat.png", { type: "image/png" });
    fireEvent.change(fileInputs[0], { target: { files: [firstFile] } });

    expect(createObjectUrlSpy).toHaveBeenCalledWith(firstFile);

    // Replacing the image must revoke the previous blob URL and preserve other fields
    const secondFile = new File(["img-2"], "chien.png", { type: "image/png" });
    fireEvent.change(fileInputs[0], { target: { files: [secondFile] } });

    expect(revokeObjectUrlSpy).toHaveBeenCalledWith("blob:http://localhost/mock-1");
    expect(createObjectUrlSpy).toHaveBeenCalledWith(secondFile);
    expect(subjectInput!.value).toBe("Campagne images");
    expect(titleInput!.value).toBe("Titre de test");

    fireEvent.click(
      screen.getByRole("button", { name: /Diffuser la campagne/i }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: /Diffuser à tous les abonnés/i }),
    );

    await waitFor(() => {
      expect(contactApi.sendEmailCampaign).toHaveBeenCalledTimes(1);
    });

    const sentDto = vi.mocked(contactApi.sendEmailCampaign).mock.calls[0][0];
    expect(sentDto.subject).toBe("Campagne images");
    expect(sentDto.blocks).toHaveLength(2);
    expect(sentDto.blocks[0]).toEqual({
      type: EmailBlockType.TITLE,
      content: "Titre de test",
    });
    expect(sentDto.blocks[1]).toMatchObject({
      type: EmailBlockType.IMAGE,
      images: [
        expect.objectContaining({
          url: "blob:http://localhost/mock-2",
          file: secondFile,
          displaySize: ImageDisplaySize.FULL,
        }),
      ],
    });
  });

  it("switches display size presets and submits custom maxHeight when selected", async () => {
    const { container } = renderComposer();

    fireEvent.change(
      container.querySelector<HTMLInputElement>('input[name="subject"]')!,
      { target: { value: "Loto Amcoeur" } },
    );
    fireEvent.change(
      container.querySelector<HTMLInputElement>('input[name="blocks.0.content"]')!,
      { target: { value: "Grand Loto" } },
    );

    fireEvent.click(screen.getByRole("button", { name: /^Images$/i }));

    // Switch from default full-width poster preset to Custom
    fireEvent.click(
      screen.getByRole("button", { name: /Affiche \(pleine largeur\)/i }),
    );
    fireEvent.click(screen.getByText("Personnalisée"));

    const maxHeightInput = container.querySelector<HTMLInputElement>(
      'input[name="blocks.1.images.0.maxHeight"]',
    );
    expect(maxHeightInput).not.toBeNull();
    expect(maxHeightInput!.value).toBe("300");

    fireEvent.change(maxHeightInput!, { target: { value: "450" } });

    // Verify switching to Petite hides the custom input, then switch back to Custom
    fireEvent.click(screen.getByRole("button", { name: /Personnalisée/i }));
    fireEvent.click(screen.getByText("Petite (200 px)"));
    expect(
      container.querySelector('input[name="blocks.1.images.0.maxHeight"]'),
    ).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Petite \(200 px\)/i }));
    fireEvent.click(screen.getByText("Personnalisée"));
    const restoredMaxHeightInput = container.querySelector<HTMLInputElement>(
      'input[name="blocks.1.images.0.maxHeight"]',
    );
    expect(restoredMaxHeightInput).not.toBeNull();
    fireEvent.change(restoredMaxHeightInput!, { target: { value: "450" } });

    fireEvent.click(
      screen.getByRole("button", { name: /Diffuser la campagne/i }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: /Diffuser à tous les abonnés/i }),
    );

    await waitFor(() => {
      expect(contactApi.sendEmailCampaign).toHaveBeenCalledTimes(1);
    });

    const sentDto = vi.mocked(contactApi.sendEmailCampaign).mock.calls[0][0];
    expect(sentDto.blocks[1]).toMatchObject({
      type: EmailBlockType.IMAGE,
      images: [
        expect.objectContaining({
          displaySize: ImageDisplaySize.CUSTOM,
          maxHeight: 450,
        }),
      ],
    });
  });

  it("switches image block layout between 1, 2, and 3 images and revokes removed blob URLs", () => {
    const { container } = renderComposer();

    fireEvent.click(screen.getByRole("button", { name: /^Images$/i }));
    expect(
      container.querySelectorAll<HTMLInputElement>('input[type="file"]'),
    ).toHaveLength(1);

    // Switch from 1 Image to 3 Images
    fireEvent.click(screen.getByRole("button", { name: /1 Image/i }));
    fireEvent.click(screen.getByText("3 Images"));

    const threeFileInputs = container.querySelectorAll<HTMLInputElement>(
      'input[type="file"]',
    );
    expect(threeFileInputs).toHaveLength(3);

    const file1 = new File(["1"], "1.png", { type: "image/png" });
    const file2 = new File(["2"], "2.png", { type: "image/png" });
    const file3 = new File(["3"], "3.png", { type: "image/png" });
    fireEvent.change(threeFileInputs[0], { target: { files: [file1] } });
    fireEvent.change(threeFileInputs[1], { target: { files: [file2] } });
    fireEvent.change(threeFileInputs[2], { target: { files: [file3] } });

    // Switch back from 3 Images to 1 Image: removed slots 2 & 3 should be revoked
    fireEvent.click(screen.getByRole("button", { name: /3 Images/i }));
    fireEvent.click(screen.getByText("1 Image"));

    expect(
      container.querySelectorAll<HTMLInputElement>('input[type="file"]'),
    ).toHaveLength(1);
    expect(revokeObjectUrlSpy).toHaveBeenCalledWith("blob:http://localhost/mock-2");
    expect(revokeObjectUrlSpy).toHaveBeenCalledWith("blob:http://localhost/mock-3");
    expect(revokeObjectUrlSpy).not.toHaveBeenCalledWith("blob:http://localhost/mock-1");
  });

  it("renders thumbnail dropzone preview, handles drop, and removes image while revoking blob URL", () => {
    renderComposer();

    fireEvent.click(screen.getByRole("button", { name: /^Images$/i }));
    const promptButton = screen.getByRole("button", {
      name: /Glisser-déposer une image ici/i,
    });
    const dropzoneContainer = promptButton.parentElement!;

    const droppedFile = new File(["poster"], "poster.png", {
      type: "image/png",
    });
    fireEvent.drop(dropzoneContainer, {
      dataTransfer: { files: [droppedFile] },
    });

    const thumbnail = screen.getByAltText(/Aperçu de l'image 1/i);
    expect(thumbnail.getAttribute("src")).toBe("blob:http://localhost/mock-1");

    expect(
      screen.getByRole("button", { name: /Remplacer/i }),
    ).toBeDefined();
    const removeButton = screen.getByRole("button", {
      name: /Supprimer l'image/i,
    });
    fireEvent.click(removeButton);

    expect(revokeObjectUrlSpy).toHaveBeenCalledWith(
      "blob:http://localhost/mock-1",
    );
    expect(screen.queryByAltText(/Aperçu de l'image 1/i)).toBeNull();
    expect(
      screen.getByRole("button", { name: /Glisser-déposer une image ici/i }),
    ).toBeDefined();
  });

  it("configures zoom click action with default hint and validates custom redirect URL", async () => {
    const { container } = renderComposer();

    fireEvent.change(
      container.querySelector<HTMLInputElement>('input[name="subject"]')!,
      { target: { value: "Loto Zoom" } },
    );
    fireEvent.change(
      container.querySelector<HTMLInputElement>('input[name="blocks.0.content"]')!,
      { target: { value: "Grand Loto" } },
    );

    fireEvent.click(screen.getByRole("button", { name: /^Images$/i }));

    // Switch click action to ZOOM and verify showZoomHint defaults to checked
    fireEvent.click(
      screen.getByRole("button", { name: /Aucune \(image statique\)/i }),
    );
    fireEvent.click(screen.getByText("Ouvrir en grand (zoom / impression)"));

    const hintCheckbox = container.querySelector<HTMLInputElement>(
      'input[name="blocks.1.images.0.showZoomHint"]',
    );
    expect(hintCheckbox).not.toBeNull();
    expect(hintCheckbox!.checked).toBe(true);

    // Switch to custom link mode and test invalid URL validation before fixing it
    fireEvent.click(
      screen.getByRole("button", {
        name: /Ouvrir en grand \(zoom \/ impression\)/i,
      }),
    );
    fireEvent.click(screen.getByText("Lien personnalisé (https://...)"));

    const linkUrlInput = container.querySelector<HTMLInputElement>(
      'input[name="blocks.1.images.0.linkUrl"]',
    );
    expect(linkUrlInput).not.toBeNull();
    fireEvent.change(linkUrlInput!, { target: { value: "not-a-valid-url" } });

    fireEvent.click(
      screen.getByRole("button", { name: /Diffuser la campagne/i }),
    );
    const errorMessage = await screen.findByText(
      /L'URL doit commencer par http:\/\/ ou https:\/\//i,
    );
    expect(errorMessage).toBeDefined();
    expect(contactApi.sendEmailCampaign).not.toHaveBeenCalled();

    fireEvent.change(linkUrlInput!, {
      target: { value: "https://www.helloasso.com/associations/amcoeur" },
    });

    fireEvent.click(
      screen.getByRole("button", { name: /Diffuser la campagne/i }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: /Diffuser à tous les abonnés/i }),
    );

    await waitFor(() => {
      expect(contactApi.sendEmailCampaign).toHaveBeenCalledTimes(1);
    });

    const sentDto = vi.mocked(contactApi.sendEmailCampaign).mock.calls[0][0];
    expect(sentDto.blocks[1]).toMatchObject({
      type: EmailBlockType.IMAGE,
      images: [
        expect.objectContaining({
          clickAction: ImageClickAction.LINK,
          linkUrl: "https://www.helloasso.com/associations/amcoeur",
          showZoomHint: false,
        }),
      ],
    });
  });

  it("adds CTA button block, switches presets, validates custom link, and submits", async () => {
    const { container } = renderComposer();

    fireEvent.change(
      container.querySelector<HTMLInputElement>('input[name="subject"]')!,
      { target: { value: "Soutien Amcoeur" } },
    );
    fireEvent.change(
      container.querySelector<HTMLInputElement>('input[name="blocks.0.content"]')!,
      { target: { value: "Aidez nos protégés" } },
    );

    fireEvent.click(screen.getByRole("button", { name: /Bouton CTA/i }));

    const labelInput = container.querySelector<HTMLInputElement>(
      'input[name="blocks.1.label"]',
    );
    const urlInput = container.querySelector<HTMLInputElement>(
      'input[name="blocks.1.url"]',
    );
    expect(labelInput).not.toBeNull();
    expect(urlInput).not.toBeNull();
    expect(labelInput!.value).toBe("Faire un don");
    expect(urlInput!.value).toBe("https://amcoeur.org/don");
    expect(urlInput!.readOnly).toBe(true);

    // Switch preset to Adoptions
    fireEvent.click(screen.getByRole("button", { name: /^Faire un don$/i }));
    fireEvent.click(screen.getByText("Voir les animaux à l'adoption"));
    expect(labelInput!.value).toBe("Voir les animaux à l'adoption");
    expect(urlInput!.value).toBe("https://amcoeur.org/adoptions");

    // Switch to custom link mode and test validation
    fireEvent.click(
      screen.getByRole("button", { name: /^Voir les animaux à l'adoption$/i }),
    );
    fireEvent.click(screen.getByText("Lien personnalisé"));
    expect(urlInput!.readOnly).toBe(false);
    expect(urlInput!.value).toBe("");

    fireEvent.change(labelInput!, { target: { value: "Réserver mon carton" } });
    fireEvent.change(urlInput!, { target: { value: "invalid-url" } });

    fireEvent.click(
      screen.getByRole("button", { name: /Diffuser la campagne/i }),
    );
    const urlError = await screen.findByText(
      /L'URL doit commencer par http:\/\/ ou https:\/\//i,
    );
    expect(urlError).toBeDefined();
    expect(contactApi.sendEmailCampaign).not.toHaveBeenCalled();

    fireEvent.change(urlInput!, {
      target: { value: "https://www.helloasso.com/associations/amcoeur/loto" },
    });

    fireEvent.click(screen.getByRole("button", { name: /Principal \(rempli\)/i }));
    fireEvent.click(screen.getByText("Secondaire (contour)"));
    fireEvent.click(screen.getByRole("button", { name: /^Centré$/i }));
    fireEvent.click(screen.getByText("Aligné à gauche"));

    fireEvent.click(
      screen.getByRole("button", { name: /Diffuser la campagne/i }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: /Diffuser à tous les abonnés/i }),
    );

    await waitFor(() => {
      expect(contactApi.sendEmailCampaign).toHaveBeenCalledTimes(1);
    });

    const sentDto = vi.mocked(contactApi.sendEmailCampaign).mock.calls[0][0];
    expect(sentDto.blocks[1]).toEqual({
      type: EmailBlockType.BUTTON,
      label: "Réserver mon carton",
      url: "https://www.helloasso.com/associations/amcoeur/loto",
      variant: EmailButtonVariant.SECONDARY,
      align: EmailButtonAlign.LEFT,
    });
  });
});
