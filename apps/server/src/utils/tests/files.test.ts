import type { PageDataServer } from "@amcoeur/types";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { deleteStoredImage } from "../../services/storageService.js";
import {
  deleteOldImages,
  deletePageImages,
  deleteUploadedImage,
} from "../files.js";

vi.mock("../../services/storageService.js", () => ({
  deleteStoredImage: vi.fn(async () => undefined),
}));

describe("delete uploaded image", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should throw an error if no imageUrl is provided", async () => {
    const imageUrl = "";
    await expect(deleteUploadedImage(imageUrl)).rejects.toThrowError(
      "Missing param imageUrl",
    );
  });

  it("should delegate deletion to deleteStoredImage", async () => {
    const imageUrl = "/api/images/anImageUrl.jpg";
    await deleteUploadedImage(imageUrl);
    expect(deleteStoredImage).toHaveBeenCalledWith(imageUrl);
  });
});

describe("delete page' images", () => {
  const page: PageDataServer = {
    name: "My page",
    route: "my-route",
    components: [],
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should not call deleteStoredImage if the page contains no components with images", async () => {
    page.components = [];
    await deletePageImages(page);
    page.components = [{ type: "TextArea", content: "My content" }];
    await deletePageImages(page);
    expect(deleteStoredImage).not.toHaveBeenCalled();
  });

  it("should call deleteStoredImage for each component with an image", async () => {
    page.components = [
      { type: "TextArea", content: "My content" },
      {
        type: "ContentPanel",
        title: "Content test title",
        imageUrl: "anImageUrl.jpg",
      },
      { type: "Image", imageUrl: "anotherimageUrl.png" },
    ];
    await deletePageImages(page);
    expect(deleteStoredImage).toHaveBeenCalledTimes(2);
    expect(deleteStoredImage).toHaveBeenCalledWith("anImageUrl.jpg");
    expect(deleteStoredImage).toHaveBeenCalledWith("anotherimageUrl.png");
  });
});

describe("delete old images", () => {
  const newPage: PageDataServer = {
    name: "My page",
    route: "my-route",
    components: [],
  };
  const oldPage: PageDataServer = {
    name: "My page",
    route: "my-route",
    components: [],
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should do nothing if either oldPage or newPage is undefined", async () => {
    await deleteOldImages(undefined, undefined);
    expect(deleteStoredImage).not.toHaveBeenCalled();
  });

  it("should not delete images when all image URLs still exist in newPage", async () => {
    newPage.components = [
      { type: "TitleBanner", imageUrl: "titleImage" },
      { type: "Image", imageUrl: "imageUrl" },
    ];

    oldPage.components = [
      { type: "TitleBanner", imageUrl: "titleImage" },
      { type: "Image", imageUrl: "imageUrl" },
    ];
    await deleteOldImages(oldPage, newPage);
    expect(deleteStoredImage).not.toHaveBeenCalled();
  });

  it("should delete images that are no longer referenced in newPage", async () => {
    newPage.components = [
      { type: "TitleBanner", imageUrl: "titleImage" },
      { type: "Image", imageUrl: "imageUrl" },
    ];

    oldPage.components = [
      { type: "TitleBanner", imageUrl: "titleImage" },
      { type: "Image", imageUrl: "imageUrl" },
      { type: "Image", imageUrl: "anOtherUrl" },
      { type: "Image", imageUrl: "totoImage" },
    ];
    await deleteOldImages(oldPage, newPage);
    expect(deleteStoredImage).toHaveBeenCalledTimes(2);
    expect(deleteStoredImage).toHaveBeenCalledWith("anOtherUrl");
    expect(deleteStoredImage).toHaveBeenCalledWith("totoImage");
  });
});
