import {
  EmailBlock,
  EmailBlockType,
  EmailButtonAlign,
  EmailButtonBlock,
  EmailButtonVariant,
  EmailCampaignDto,
  EmailImageBlock,
  ImageAspectRatio,
  ImageClickAction,
  ImageDisplaySize,
} from "@amcoeur/types";
import {
  AlignLeft,
  Image as ImageIcon,
  MousePointerClick,
  RefreshCw,
  Trash2,
  Type,
  UploadCloud,
} from "lucide-react";
import { DragEvent, useEffect, useRef, useState } from "react";
import {
  Control,
  Controller,
  FieldErrors,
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
import {
  CTA_BUTTON_PRESETS,
  CTA_CUSTOM_PRESET_ID,
  resolveCtaPresetId,
} from "../constants/ctaPresets";

interface EmailBlocksEditorProps {
  control: Control<EmailCampaignDto>;
  register: UseFormRegister<EmailCampaignDto>;
  setValue: UseFormSetValue<EmailCampaignDto>;
  blocks: EmailBlock[];
  errors?: FieldErrors<EmailCampaignDto>;
}

const DEFAULT_CUSTOM_MAX_HEIGHT = 300;

const createDefaultImageSlot = (): EmailImageBlock["images"][number] => ({
  aspectRatio: ImageAspectRatio.AUTO,
  displaySize: ImageDisplaySize.FULL,
  caption: "",
  clickAction: ImageClickAction.NONE,
  linkUrl: "",
  showZoomHint: false,
});

const resolveSlotDisplaySize = (
  img: EmailImageBlock["images"][number],
): ImageDisplaySize =>
  img.displaySize ??
  (typeof img.maxHeight === "number"
    ? ImageDisplaySize.CUSTOM
    : ImageDisplaySize.FULL);

const getImageFieldError = (
  errors: FieldErrors<EmailCampaignDto> | undefined,
  blockIndex: number,
  imgIndex: number,
  field: "linkUrl",
): string | undefined => {
  const blockErrors = errors?.blocks?.[blockIndex] as
    | FieldErrors<EmailImageBlock>
    | undefined;
  const message = blockErrors?.images?.[imgIndex]?.[field]?.message;
  return typeof message === "string" ? message : undefined;
};

const getButtonFieldError = (
  errors: FieldErrors<EmailCampaignDto> | undefined,
  blockIndex: number,
  field: "label" | "url",
): string | undefined => {
  const blockErrors = errors?.blocks?.[blockIndex] as
    | FieldErrors<EmailButtonBlock>
    | undefined;
  const message = blockErrors?.[field]?.message;
  return typeof message === "string" ? message : undefined;
};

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
  errors,
}: EmailBlocksEditorProps) => {
  const { t } = useTranslation();
  const { fields, append, remove, move } = useFieldArray({
    control,
    name: "blocks",
  });
  const blobUrlsRef = useRef<Set<string>>(new Set());
  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const [dragOverSlot, setDragOverSlot] = useState<string | null>(null);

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

  const handleClickActionChange = (
    blockIndex: number,
    imgIndex: number,
    nextAction: ImageClickAction,
  ) => {
    const block = blocks[blockIndex];
    const previousAction =
      block?.type === EmailBlockType.IMAGE
        ? block.images[imgIndex]?.clickAction
        : undefined;

    setValue(`blocks.${blockIndex}.images.${imgIndex}.clickAction`, nextAction, {
      shouldDirty: true,
      shouldValidate: true,
    });

    if (nextAction === ImageClickAction.ZOOM) {
      if (previousAction !== ImageClickAction.ZOOM) {
        setValue(`blocks.${blockIndex}.images.${imgIndex}.showZoomHint`, true, {
          shouldDirty: true,
        });
      }
      setValue(`blocks.${blockIndex}.images.${imgIndex}.linkUrl`, "", {
        shouldDirty: true,
        shouldValidate: true,
      });
      return;
    }

    setValue(`blocks.${blockIndex}.images.${imgIndex}.showZoomHint`, false, {
      shouldDirty: true,
    });

    if (nextAction !== ImageClickAction.LINK) {
      setValue(`blocks.${blockIndex}.images.${imgIndex}.linkUrl`, "", {
        shouldDirty: true,
        shouldValidate: true,
      });
    }
  };

  const handleImageDrop = (
    event: DragEvent<HTMLDivElement>,
    slotKey: string,
    blockIndex: number,
    imgIndex: number,
    onChange: (file: File | undefined) => void,
  ) => {
    event.preventDefault();
    setDragOverSlot((current) => (current === slotKey ? null : current));
    const droppedFile = event.dataTransfer?.files?.[0];
    if (
      droppedFile &&
      (!droppedFile.type || droppedFile.type.startsWith("image/"))
    ) {
      handleImageChange(droppedFile, blockIndex, imgIndex, onChange);
    }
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

  const clickActionOptions = [
    {
      label: t("emailing.composer.imageBlock.clickActions.none"),
      value: ImageClickAction.NONE,
    },
    {
      label: t("emailing.composer.imageBlock.clickActions.zoom"),
      value: ImageClickAction.ZOOM,
    },
    {
      label: t("emailing.composer.imageBlock.clickActions.link"),
      value: ImageClickAction.LINK,
    },
  ];

  const handleButtonPresetChange = (blockIndex: number, nextPresetId: string) => {
    if (nextPresetId === CTA_CUSTOM_PRESET_ID) {
      const currentBlock = blocks[blockIndex];
      if (
        currentBlock?.type === EmailBlockType.BUTTON &&
        resolveCtaPresetId(currentBlock.url) !== CTA_CUSTOM_PRESET_ID
      ) {
        setValue(`blocks.${blockIndex}.url`, "", {
          shouldDirty: true,
          shouldValidate: true,
        });
      }
      return;
    }

    const preset = CTA_BUTTON_PRESETS.find((item) => item.id === nextPresetId);
    if (!preset) {
      return;
    }

    setValue(`blocks.${blockIndex}.label`, t(preset.labelKey), {
      shouldDirty: true,
      shouldValidate: true,
    });
    setValue(`blocks.${blockIndex}.url`, preset.url, {
      shouldDirty: true,
      shouldValidate: true,
    });
  };

  const buttonPresetOptions = [
    ...CTA_BUTTON_PRESETS.map((preset) => ({
      label: t(preset.labelKey),
      value: preset.id,
    })),
    {
      label: t("emailing.composer.buttonBlock.customPreset"),
      value: CTA_CUSTOM_PRESET_ID,
    },
  ];

  const buttonVariantOptions = [
    {
      label: t("emailing.composer.buttonBlock.variants.primary"),
      value: EmailButtonVariant.PRIMARY,
    },
    {
      label: t("emailing.composer.buttonBlock.variants.secondary"),
      value: EmailButtonVariant.SECONDARY,
    },
  ];

  const buttonAlignOptions = [
    {
      label: t("emailing.composer.buttonBlock.alignments.center"),
      value: EmailButtonAlign.CENTER,
    },
    {
      label: t("emailing.composer.buttonBlock.alignments.left"),
      value: EmailButtonAlign.LEFT,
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
                      gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
                      gap: "1.5rem",
                    })}
                  >
                    {block.images.map((img, imgIndex: number) => {
                      const currentSize = resolveSlotDisplaySize(img);
                      const currentClickAction =
                        img.clickAction ?? ImageClickAction.NONE;
                      const slotKey = `${field.id}-${imgIndex}`;
                      const isDragging = dragOverSlot === slotKey;

                      return (
                        <div key={imgIndex} className={imageEditCardStyle}>
                          <span className={slotHeaderStyle}>
                            {t("emailing.composer.imageBlock.slotTitle", {
                              index: imgIndex + 1,
                            })}
                          </span>
                          <Controller
                            control={control}
                            name={`blocks.${index}.images.${imgIndex}.file`}
                            render={({ field: { onChange } }) => (
                              <div
                                className={
                                  isDragging
                                    ? dropzoneActiveStyle
                                    : dropzoneIdleStyle
                                }
                                onDragOver={(e) => {
                                  e.preventDefault();
                                  setDragOverSlot(slotKey);
                                }}
                                onDragLeave={() =>
                                  setDragOverSlot((current) =>
                                    current === slotKey ? null : current,
                                  )
                                }
                                onDrop={(e) =>
                                  handleImageDrop(
                                    e,
                                    slotKey,
                                    index,
                                    imgIndex,
                                    onChange,
                                  )
                                }
                              >
                                <input
                                  ref={(el) => {
                                    fileInputRefs.current[slotKey] = el;
                                  }}
                                  type="file"
                                  accept="image/*"
                                  aria-label={t(
                                    "emailing.composer.imageBlock.slotTitle",
                                    { index: imgIndex + 1 },
                                  )}
                                  style={{ display: "none" }}
                                  onChange={(e) => {
                                    handleImageChange(
                                      e.target.files?.[0],
                                      index,
                                      imgIndex,
                                      onChange,
                                    );
                                    e.target.value = "";
                                  }}
                                />
                                {img.url ? (
                                  <div className={thumbnailContainerStyle}>
                                    <img
                                      src={img.url}
                                      alt={t(
                                        "emailing.composer.imageBlock.previewAlt",
                                        { index: imgIndex + 1 },
                                      )}
                                      className={thumbnailImageStyle}
                                    />
                                    <div className={thumbnailActionsStyle}>
                                      <button
                                        type="button"
                                        className={slotActionButtonStyle}
                                        onClick={() =>
                                          fileInputRefs.current[slotKey]?.click()
                                        }
                                      >
                                        <RefreshCw size={14} />
                                        {t(
                                          "emailing.composer.imageBlock.replaceButton",
                                        )}
                                      </button>
                                      <button
                                        type="button"
                                        className={slotRemoveButtonStyle}
                                        onClick={() =>
                                          handleImageChange(
                                            undefined,
                                            index,
                                            imgIndex,
                                            onChange,
                                          )
                                        }
                                      >
                                        <Trash2 size={14} />
                                        {t(
                                          "emailing.composer.imageBlock.removeButton",
                                        )}
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    className={dropzonePromptButtonStyle}
                                    onClick={() =>
                                      fileInputRefs.current[slotKey]?.click()
                                    }
                                  >
                                    <UploadCloud size={22} />
                                    <span>
                                      {isDragging
                                        ? t(
                                            "emailing.composer.imageBlock.dropzoneActive",
                                          )
                                        : t(
                                            "emailing.composer.imageBlock.dropzoneHint",
                                          )}
                                    </span>
                                  </button>
                                )}
                              </div>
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
                          <FormSelect
                            options={clickActionOptions}
                            value={currentClickAction}
                            onChange={(val) =>
                              handleClickActionChange(
                                index,
                                imgIndex,
                                val as ImageClickAction,
                              )
                            }
                          >
                            {t("emailing.composer.imageBlock.clickActionLabel")}
                          </FormSelect>
                          {currentClickAction === ImageClickAction.ZOOM && (
                            <FormInput
                              type="checkbox"
                              register={register(
                                `blocks.${index}.images.${imgIndex}.showZoomHint`,
                              )}
                            >
                              {t(
                                "emailing.composer.imageBlock.showZoomHintLabel",
                              )}
                            </FormInput>
                          )}
                          {currentClickAction === ImageClickAction.LINK && (
                            <FormInput
                              type="url"
                              register={register(
                                `blocks.${index}.images.${imgIndex}.linkUrl`,
                              )}
                              placeholder={t(
                                "emailing.composer.imageBlock.linkUrlPlaceholder",
                              )}
                              errorMessage={getImageFieldError(
                                errors,
                                index,
                                imgIndex,
                                "linkUrl",
                              )}
                              width="medium"
                            >
                              {t("emailing.composer.imageBlock.linkUrlLabel")}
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

              {block.type === EmailBlockType.BUTTON && (() => {
                const activePresetId = resolveCtaPresetId(block.url);
                const isCustomPreset = activePresetId === CTA_CUSTOM_PRESET_ID;

                return (
                  <div className={buttonBlockGridStyle}>
                    <FormSelect
                      options={buttonPresetOptions}
                      value={activePresetId}
                      onChange={(val) => handleButtonPresetChange(index, val)}
                    >
                      {t("emailing.composer.buttonBlock.presetLabel")}
                    </FormSelect>
                    <div className={buttonTwoColumnRowStyle}>
                      <FormInput
                        register={register(`blocks.${index}.label`)}
                        placeholder={t(
                          "emailing.composer.buttonBlock.labelPlaceholder",
                        )}
                        errorMessage={getButtonFieldError(errors, index, "label")}
                      >
                        {t("emailing.composer.buttonBlock.labelLabel")}
                      </FormInput>
                      <FormInput
                        type="url"
                        register={register(`blocks.${index}.url`)}
                        placeholder={t(
                          "emailing.composer.buttonBlock.urlPlaceholder",
                        )}
                        readOnly={!isCustomPreset}
                        errorMessage={getButtonFieldError(errors, index, "url")}
                      >
                        {t("emailing.composer.buttonBlock.urlLabel")}
                      </FormInput>
                    </div>
                    <div className={buttonTwoColumnRowStyle}>
                      <FormSelect
                        options={buttonVariantOptions}
                        value={block.variant ?? EmailButtonVariant.PRIMARY}
                        onChange={(val) =>
                          setValue(
                            `blocks.${index}.variant`,
                            val as EmailButtonVariant,
                            { shouldDirty: true },
                          )
                        }
                      >
                        {t("emailing.composer.buttonBlock.variantLabel")}
                      </FormSelect>
                      <FormSelect
                        options={buttonAlignOptions}
                        value={block.align ?? EmailButtonAlign.CENTER}
                        onChange={(val) =>
                          setValue(
                            `blocks.${index}.align`,
                            val as EmailButtonAlign,
                            { shouldDirty: true },
                          )
                        }
                      >
                        {t("emailing.composer.buttonBlock.alignLabel")}
                      </FormSelect>
                    </div>
                  </div>
                );
              })()}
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
        <button
          type="button"
          onClick={() =>
            append({
              type: EmailBlockType.BUTTON,
              label: t(CTA_BUTTON_PRESETS[0].labelKey),
              url: CTA_BUTTON_PRESETS[0].url,
              variant: EmailButtonVariant.PRIMARY,
              align: EmailButtonAlign.CENTER,
            })
          }
          className={addBlockButtonStyle}
        >
          <MousePointerClick size={18} /> {t("emailing.composer.addButton")}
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
const buttonBlockGridStyle = css({
  display: "flex",
  flexDirection: "column",
  gap: "1rem",
});
const buttonTwoColumnRowStyle = css({
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
  gap: "1rem",
});
const addButtonsStyle = css({
  display: "flex",
  flexWrap: "wrap",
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
const slotHeaderStyle = css({
  fontSize: "0.875rem",
  fontWeight: "600",
  color: "white",
});
const dropzoneBase = {
  borderRadius: "10px",
  padding: "0.75rem",
  borderWidth: "1.5px",
  borderStyle: "dashed",
  transition: "border-color 0.15s ease, background-color 0.15s ease",
};
const dropzoneIdleStyle = css({
  ...dropzoneBase,
  borderColor: "rgba(255, 255, 255, 0.2)",
  backgroundColor: "rgba(255, 255, 255, 0.02)",
});
const dropzoneActiveStyle = css({
  ...dropzoneBase,
  borderColor: "rgba(225, 29, 72, 0.85)",
  backgroundColor: "rgba(225, 29, 72, 0.1)",
});
const dropzonePromptButtonStyle = css({
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  gap: "0.5rem",
  width: "100%",
  minHeight: "100px",
  padding: "0.75rem",
  border: "none",
  backgroundColor: "transparent",
  color: "rgba(255, 255, 255, 0.8)",
  fontSize: "0.85rem",
  textAlign: "center",
  cursor: "pointer",
});
const thumbnailContainerStyle = css({
  display: "flex",
  flexDirection: "column",
  gap: "0.75rem",
  alignItems: "center",
});
const thumbnailImageStyle = css({
  width: "100%",
  maxHeight: "180px",
  objectFit: "contain",
  borderRadius: "8px",
  backgroundColor: "#f0f0f0",
});
const thumbnailActionsStyle = css({
  display: "flex",
  gap: "0.5rem",
  flexWrap: "wrap",
  justifyContent: "center",
});
const slotActionButtonStyle = css({
  display: "inline-flex",
  alignItems: "center",
  gap: "0.35rem",
  padding: "0.4rem 0.75rem",
  borderRadius: "6px",
  border: "1px solid rgba(255, 255, 255, 0.2)",
  backgroundColor: "rgba(255, 255, 255, 0.06)",
  color: "white",
  fontSize: "0.8rem",
  cursor: "pointer",
  "&:hover": { backgroundColor: "rgba(255, 255, 255, 0.12)" },
});
const slotRemoveButtonStyle = css({
  display: "inline-flex",
  alignItems: "center",
  gap: "0.35rem",
  padding: "0.4rem 0.75rem",
  borderRadius: "6px",
  border: "1px solid rgba(225, 29, 72, 0.45)",
  backgroundColor: "rgba(225, 29, 72, 0.15)",
  color: "#fda4af",
  fontSize: "0.8rem",
  cursor: "pointer",
  "&:hover": { backgroundColor: "rgba(225, 29, 72, 0.25)" },
});
