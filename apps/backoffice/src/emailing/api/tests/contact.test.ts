import { EmailBlockType, ImageAspectRatio } from "@amcoeur/types";
import axios from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { sendEmailCampaign } from "../contact";

vi.mock("axios", () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}));

describe("sendEmailCampaign API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("sends explicit fileSlots matching only uploaded files when mixing reused URLs and new uploads", async () => {
    vi.mocked(axios.post).mockResolvedValue({
      data: {
        message: "Campagne envoyée avec succès",
        target: "amcoeur@amcoeur.org",
        isTest: false,
      },
    });

    const newFile = new File(["img-bytes"], "photo.jpg", {
      type: "image/jpeg",
    });

    await sendEmailCampaign({
      subject: "Newsletter mixte",
      blocks: [
        { type: EmailBlockType.TITLE, content: "Bonjour" },
        {
          type: EmailBlockType.IMAGE,
          images: [
            {
              url: "https://api.amcoeur.org/images/reused.jpg",
              aspectRatio: ImageAspectRatio.AUTO,
              maxHeight: 300,
              caption: "Reprise",
            },
            {
              url: "blob:http://localhost:3002/new-preview",
              file: newFile,
              aspectRatio: ImageAspectRatio.AUTO,
              maxHeight: 300,
              caption: "Nouvelle",
            },
          ],
        },
      ],
    });

    expect(axios.post).toHaveBeenCalledTimes(1);
    const [url, body] = vi.mocked(axios.post).mock.calls[0];
    expect(url).toBe("/api/emailing/send-campaign");
    expect(body).toBeInstanceOf(FormData);

    const formData = body as FormData;
    expect(formData.get("fileSlots")).toBe('["1.1"]');
    expect(formData.getAll("files")).toEqual([newFile]);
  });
});
