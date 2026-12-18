import {
  EmailBlock,
  EmailBlockType,
  EmailCampaignDto,
  EmailImageBlock,
  ImageAspectRatio,
  ImageDisplaySize,
} from "@amcoeur/types";
import { AlignLeft, Image as ImageIcon, Type } from "lucide-react";
import { useEffect, useRef } from "react";
import {
  Control,
  Controller,
  useFieldArray,
  UseFormRegister,
  UseFormSetValue,
} from "react-hook-form";
import { useTranslation } from "react-i18next";

import { css } from "../../../styled-system/css";
import FormCodeArea from "../../global/components/molecules/Form/FormCodeArea";
import FormInput from "../../global/components/molecules/Form/FormInput";
import FormSelect from "../../global/components/molecules/Form/FormSelect";
import DynamicContainer from "../../global/components/organisms/DynamicContainer/DynamicContainer";

interface EmailBlocksEditorProps {
  control: Control<EmailCampaignDto>;
  register: UseFormRegister<EmailCampaignDto>;
  setValue: UseFormSetValue<EmailCampaignDto>;
  blocks: EmailBlock[];
}

const DEFAULT_CUSTOM_MAX_HEIGHT = 300;

const createDefaultImageSlot = (): EmailImageBlock["images"][number] => ({
  aspectRatio: ImageAspectRatio.AUTO,
  displaySize: ImageDisplaySize.FULL,
  caption: "",
});

const resolveSlotDisplaySize = (
  img: EmailImageBlock["images"][number],
): ImageDisplaySize =>
  img.displaySize ??
  (typeof img.maxHeight === "number"
    ? ImageDisplaySize.CUSTOM
    : ImageDisplaySize.FULL);

const parseOptionalPositiveNumber = (val: unknown): number | undefined => {
  if (typeof val === "number") {
    return Number.isNaN(val) ? undefined : val;
  }
  if (typeof val === "string" && val.trim() !== "") {
    const parsed = Number(val);
    return Number.isNaN(parsed) ? undefined : parsed;
  }
  return undefined;
};

/**
 * Component for managing the list of blocks in an email campaign.
 * Handles adding, removing, and reordering titles, text, and images.
 */
export const EmailBlocksEditor = ({
  control,
  register,
  setValue,
  blocks,
}: EmailBlocksEditorProps) => {
  const { t } = useTranslation();
  const { fields, append, remove, move } = useFieldArray({
    control,
    name: "blocks",
  });
  const blobUrlsRef = useRef<Set<string>>(new Set());

  const revokeBlobUrl = (url: string | undefined) => {
    if (url && url.startsWith("blob:")) {
      URL.revokeObjectURL(url);
      blobUrlsRef.current.delete(url);
    }
  };

  useEffect(() => {
    const trackedUrls = blobUrlsRef.current;
    return () => {
      trackedUrls.forEach((url) => URL.revokeObjectURL(url));
      trackedUrls.clear();
    };
  }, []);

  const handleLayoutChange = (index: number, count: number) => {
    const block = blocks[index];
    if (!block || block.type !== EmailBlockType.IMAGE) return;

    const currentImages = block.images;
    currentImages.slice(count).forEach((img) => revokeBlobUrl(img.url));

    const newImages: EmailImageBlock["images"] = Array.from(
      { length: count },
      (_, i) => currentImages[i] || createDefaultImageSlot(),
    );
    setValue(`blocks.${index}.images`, newImages, { shouldDirty: true });
  };

  const handleImageChange = (
    file: File | undefined,
    blockIndex: number,
    imgIndex: number,
    onChange: (f: File | undefined) => void,
  ) => {
    const block = blocks[blockIndex];
    const previousUrl =
      block?.type === EmailBlockType.IMAGE
        ? block.images[imgIndex]?.url
        : undefined;
    revokeBlobUrl(previousUrl);

    if (file) {
      const previewUrl = URL.createObjectURL(file);
      blobUrlsRef.current.add(previewUrl);
      setValue(`blocks.${blockIndex}.images.${imgIndex}.url`, previewUrl, {
        shouldDirty: true,
      });
      onChange(file);
    } else {
      setValue(`blocks.${blockIndex}.images.${imgIndex}.url`, "", {
        shouldDirty: true,
      });
      onChange(undefined);
    }
  };

  const handleDisplaySizeChange = (
    blockIndex: number,
    imgIndex: number,
    nextSize: ImageDisplaySize,
  ) => {
    const block = blocks[blockIndex];
    const currentMaxHeight =
      block?.type === EmailBlockType.IMAGE
        ? block.images[imgIndex]?.maxHeight
        : undefined;

    setValue(`blocks.${blockIndex}.images.${imgIndex}.displaySize`, nextSize, {
      shouldDirty: true,
    });

    if (nextSize === ImageDisplaySize.CUSTOM) {
      if (typeof currentMaxHeight !== "number" || currentMaxHeight <= 0) {
        setValue(
          `blocks.${blockIndex}.images.${imgIndex}.maxHeight`,
          DEFAULT_CUSTOM_MAX_HEIGHT,
          { shouldDirty: true },
        );
      }
      return;
    }

    setValue(`blocks.${blockIndex}.images.${imgIndex}.maxHeight`, undefined, {
      shouldDirty: true,
    });
  };

  const handleRemoveBlock = (index: number) => {
    const block = blocks[index];
    if (block?.type === EmailBlockType.IMAGE) {
      block.images.forEach((img) => revokeBlobUrl(img.url));
    }
    remove(index);
  };

  const sizeOptions = [
    {
      label: t("emailing.composer.imageBlock.sizes.full"),
      value: ImageDisplaySize.FULL,
    },
    {
      label: t("emailing.composer.imageBlock.sizes.medium"),
      value: ImageDisplaySize.MEDIUM,
    },
    {
      label: t("emailing.composer.imageBlock.sizes.small"),
      value: ImageDisplaySize.SMALL,
    },
    {
      label: t("emailing.composer.imageBlock.sizes.custom"),
      value: ImageDisplaySize.CUSTOM,
    },
  ];

  return (
    <>
      <div className={blocksContainerStyle}>
        {fields.map((field, index) => {
          const block = blocks[index];
          if (!block) return null;

          return (
            <DynamicContainer
              key={field.id}
              onDelete={() => handleRemoveBlock(index)}
              onMoveUp={index > 0 ? () => move(index, index - 1) : undefined}
              onMoveDown={
                index < fields.length - 1 ? () => move(index, index + 1) : undefined
              }
            >
              {block.type === EmailBlockType.TITLE && (
                <FormInput register={register(`blocks.${index}.content`)}>
                  Titre
                </FormInput>
              )}

              {block.type === EmailBlockType.TEXT && (
                <Controller
                  control={control}
                  name={`blocks.${index}.content`}
                  render={({ field: renderField }) => (
                    <FormCodeArea {...renderField} height="300px">
                      Contenu Markdown
                    </FormCodeArea>
                  )}
                />
              )}

              {block.type === EmailBlockType.IMAGE && (
                <div
                  className={css({
                    display: "flex",
                    flexDirection: "column",
                    gap: "1.5rem",
                  })}
                >
                  <div className={css({ maxWidth: "250px" })}>
                    <FormSelect
                      options={[
                        { label: "1 Image", value: "1" },
                        { label: "2 Images", value: "2" },
                        { label: "3 Images", value: "3" },
                      ]}
                      value={String(block.images.length)}
                      onChange={(val) =>
                        handleLayoutChange(index, parseInt(val, 10))
                      }
                    >
                      Disposition
                    </FormSelect>
                  </div>
                  <div
                    className={css({
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
                      gap: "1.5rem",
                    })}
                  >
                    {block.images.map((img, imgIndex: number) => {
                      const currentSize = resolveSlotDisplaySize(img);

                      return (
                        <div key={imgIndex} className={imageEditCardStyle}>
                          <Controller
                            control={control}
                            name={`blocks.${index}.images.${imgIndex}.file`}
                            render={({ field: { onChange } }) => (
                              <FormInput
                                type="file"
                                accept="image/*"
                                onChange={(e) =>
                                  handleImageChange(
                                    e.target.files?.[0],
                                    index,
                                    imgIndex,
                                    onChange,
                                  )
                                }
                              >
                                Image {imgIndex + 1}
                              </FormInput>
                            )}
                          />
                          <FormSelect
                            options={sizeOptions}
                            value={currentSize}
                            onChange={(val) =>
                              handleDisplaySizeChange(
                                index,
                                imgIndex,
                                val as ImageDisplaySize,
                              )
                            }
                          >
                            {t("emailing.composer.imageBlock.sizeLabel")}
                          </FormSelect>
                          {currentSize === ImageDisplaySize.CUSTOM && (
                            <FormInput
                              type="number"
                              register={register(
                                `blocks.${index}.images.${imgIndex}.maxHeight`,
                                { setValueAs: parseOptionalPositiveNumber },
                              )}
                              width="small"
                            >
                              {t("emailing.composer.imageBlock.maxHeightLabel")}
                            </FormInput>
                          )}
                          <FormInput
                            register={register(
                              `blocks.${index}.images.${imgIndex}.caption`,
                            )}
                            placeholder="Légende de la photo..."
                            width="medium"
                          >
                            Légende
                          </FormInput>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </DynamicContainer>
          );
        })}
      </div>

      <div className={addButtonsStyle}>
        <button
          type="button"
          onClick={() => append({ type: EmailBlockType.TITLE, content: "" })}
          className={addBlockButtonStyle}
        >
          <Type size={18} /> Titre
        </button>
        <button
          type="button"
          onClick={() => append({ type: EmailBlockType.TEXT, content: "" })}
          className={addBlockButtonStyle}
        >
          <AlignLeft size={18} /> Texte
        </button>
        <button
          type="button"
          onClick={() =>
            append({
              type: EmailBlockType.IMAGE,
              images: [createDefaultImageSlot()],
            })
          }
          className={addBlockButtonStyle}
        >
          <ImageIcon size={18} /> Images
        </button>
      </div>
    </>
  );
};

const blocksContainerStyle = css({
  display: "flex",
  flexDirection: "column",
  gap: "1rem",
});
const addButtonsStyle = css({
  display: "flex",
  gap: "1.5rem",
  justifyContent: "center",
  padding: "2rem",
  border: "2px dashed",
  borderColor: "rgba(225, 29, 72, 0.3)",
  borderRadius: "20px",
  backgroundColor: "rgba(225, 29, 72, 0.02)",
  margin: "1rem 0",
});
const addBlockButtonStyle = css({
  display: "flex",
  alignItems: "center",
  gap: "0.5rem",
  padding: "0.5rem 1rem",
  borderRadius: "8px",
  color: "white",
  cursor: "pointer",
  border: "none",
  backgroundColor: "transparent",
  "&:hover": { backgroundColor: "rgba(225, 29, 72, 0.1)" },
});
const imageEditCardStyle = css({
  display: "flex",
  flexDirection: "column",
  gap: "1rem",
  padding: "1rem",
  backgroundColor: "rgba(255,255,255,0.03)",
  borderRadius: "12px",
  border: "1px solid rgba(255,255,255,0.05)",
});
