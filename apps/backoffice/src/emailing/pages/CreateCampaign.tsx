import { EmailPayload } from "@amcoeur/email-builder";
import { EmailBlockType, EmailCampaignDto, emailCampaignSchema } from "@amcoeur/types";
import { zodResolver } from "@hookform/resolvers/zod";
import axios from "axios";
import { Edit3, Eye, Send, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useLocation } from "react-router";

import { css, cx } from "../../../styled-system/css";
import Button from "../../global/components/atoms/Button/Button";
import Spinner from "../../global/components/atoms/Spinner/Spinner";
import FormInput from "../../global/components/molecules/Form/FormInput";
import Modal from "../../global/components/molecules/Modal/Modal";
import { EmailBlocksEditor } from "../components/EmailBlocksEditor";
import { EmailPreviewFrame } from "../components/EmailPreviewFrame";
import { useGetMailingListStats, useSendEmailCampaign } from "../hooks/useContacts";
import type { CampaignHistoryItem } from "../types";
import {
  campaignSnapshotsToFormBlocks,
  clearCampaignDraft,
  createEmptyCampaignDefaults,
  loadCampaignDraft,
  saveCampaignDraft,
  type StoredCampaignDraft,
} from "../utils/campaignDraft";

const DRAFT_AUTOSAVE_DELAY_MS = 600;

const isDuplicateState = (
  state: unknown,
): state is { duplicateFrom: CampaignHistoryItem } =>
  typeof state === "object" &&
  state !== null &&
  "duplicateFrom" in state &&
  typeof (state as { duplicateFrom: unknown }).duplicateFrom === "object" &&
  (state as { duplicateFrom: unknown }).duplicateFrom !== null;

/**
 * Extracts a user-friendly reason from a failed send request.
 */
const extractSendErrorReason = (error: unknown): string | null => {
  if (axios.isAxiosError(error)) {
    const data: unknown = error.response?.data;
    if (typeof data === "string" && data.trim()) {
      return data.trim();
    }
    if (
      typeof data === "object" &&
      data !== null &&
      "message" in data &&
      typeof (data as { message: unknown }).message === "string"
    ) {
      return (data as { message: string }).message;
    }
  }
  return null;
};

type InitialComposerState = {
  defaults: EmailCampaignDto;
  restoredDraft: StoredCampaignDraft | null;
  duplicatedSubject: string | null;
  missingImages: boolean;
};

const computeInitialState = (locationState: unknown): InitialComposerState => {
  if (isDuplicateState(locationState)) {
    const source = locationState.duplicateFrom;
    const blocks = campaignSnapshotsToFormBlocks(source.blocks);
    return {
      defaults: {
        subject: source.subject,
        preheader: source.preheader ?? "",
        targetEmail: "",
        blocks,
      },
      restoredDraft: null,
      duplicatedSubject: source.subject,
      missingImages: blocks.some(
        (block) =>
          block.type === EmailBlockType.IMAGE &&
          block.images.some((img) => !img.url),
      ),
    };
  }

  const draft = loadCampaignDraft();
  if (draft) {
    return {
      defaults: {
        subject: draft.subject,
        preheader: draft.preheader ?? "",
        targetEmail: draft.targetEmail ?? "",
        blocks: campaignSnapshotsToFormBlocks(draft.blocks),
      },
      restoredDraft: draft,
      duplicatedSubject: null,
      missingImages: draft.hadLocalImages,
    };
  }

  return {
    defaults: createEmptyCampaignDefaults(),
    restoredDraft: null,
    duplicatedSubject: null,
    missingImages: false,
  };
};

/**
 * Main page for composing and diffusing email campaigns.
 * Features a dynamic block-based editor with a real-time responsive preview,
 * local draft persistence, explicit test-vs-broadcast confirmation and send error feedback.
 *
 * @returns The campaign builder interface
 */
function CreateCampaign() {
  const { t } = useTranslation();
  const location = useLocation();
  const [initial] = useState(() => computeInitialState(location.state));
  const [restoredDraft, setRestoredDraft] = useState(initial.restoredDraft);
  const [duplicatedSubject, setDuplicatedSubject] = useState(
    initial.duplicatedSubject,
  );
  const [missingImages, setMissingImages] = useState(initial.missingImages);

  const [view, setView] = useState<"edit" | "preview">("edit");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [successMessage, setSuccessMessage] = useState("");
  const [sendError, setSendError] = useState<string | null>(null);
  const [formData, setFormData] = useState<EmailCampaignDto | null>(null);
  const isSubmittingRef = useRef(false);

  const { register, control, handleSubmit, watch, reset, setValue, formState: { errors } } = useForm<EmailCampaignDto>({
    resolver: zodResolver(emailCampaignSchema),
    defaultValues: initial.defaults,
  });

  const { data: statsData } = useGetMailingListStats();

  const { mutate: sendCampaign, isPending: isSending } = useSendEmailCampaign({
    onSuccess: (data) => {
      isSubmittingRef.current = false;
      clearCampaignDraft();
      setRestoredDraft(null);
      setDuplicatedSubject(null);
      setMissingImages(false);
      setSendError(null);
      setSuccessMessage(
        data.isTest
          ? t("emailing.composer.modal.successTest", { target: data.target })
          : t("emailing.composer.modal.successBroadcast"),
      );
      setIsSuccess(true);
      reset(createEmptyCampaignDefaults());
    },
    onError: (error) => {
      isSubmittingRef.current = false;
      const reason = extractSendErrorReason(error);
      setSendError(
        reason
          ? t("emailing.composer.modal.errorWithReason", { reason })
          : t("emailing.composer.modal.genericError"),
      );
    },
  });

  const campaign = watch();
  const preheaderLength = (campaign.preheader ?? "").trim().length;

  // Debounced autosave of the draft in localStorage (image File blobs are never persisted)
  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      saveCampaignDraft(campaign);
    }, DRAFT_AUTOSAVE_DELAY_MS);
    return () => window.clearTimeout(timeoutId);
  }, [campaign]);

  /**
   * Mapping logic to convert form data (EmailCampaignDto) to the internal library format (EmailPayload).
   */
  const emailPayload: EmailPayload = useMemo(() => {
    return {
      subject: campaign.subject || "Sans objet",
      preheader: campaign.preheader?.trim() || undefined,
      blocks: (campaign.blocks || []).map((block) => {
        if (block.type === EmailBlockType.TITLE) {
          return { type: "title", content: block.content };
        }
        if (block.type === EmailBlockType.TEXT) {
          return { type: "text", markdown: block.content };
        }
        if (block.type === EmailBlockType.IMAGE) {
          return {
            type: "image",
            layout: block.images.length === 1 ? "single" : block.images.length === 2 ? "duo" : "trio",
            images: block.images.map(img => ({
              url: img.url || "",
              alt: img.caption || "",
              displaySize: img.displaySize,
              maxHeight: img.maxHeight,
              caption: img.caption,
            }))
          };
        }
        if (block.type === EmailBlockType.BUTTON) {
          return {
            type: "button",
            label: block.label,
            url: block.url,
            variant: block.variant,
            align: block.align,
          };
        }
        return { type: "title", content: "" }; // Fallback
      }) as EmailPayload["blocks"]
    };
  }, [campaign]);

  /**
   * Triggers the confirmation modal before final sending.
   */
  const onSubmit = (data: EmailCampaignDto) => {
    setFormData(data);
    setIsSuccess(false);
    setSendError(null);
    setIsModalOpen(true);
  };

  /**
   * Actually triggers the API call from within the modal (guarded against duplicate submissions).
   */
  const handleConfirmSend = () => {
    if (!formData || isSending || isSubmittingRef.current) {
      return;
    }
    isSubmittingRef.current = true;
    setSendError(null);
    sendCampaign(formData);
  };

  /**
   * Closes the modal if not currently sending. Form content is preserved unless the send succeeded.
   */
  const handleCloseModal = () => {
    if (!isSending) {
      setIsModalOpen(false);
      setIsSuccess(false);
      setSendError(null);
    }
  };

  /**
   * Discards the locally saved draft and resets the composer.
   */
  const handleDiscardDraft = () => {
    clearCampaignDraft();
    setRestoredDraft(null);
    setDuplicatedSubject(null);
    setMissingImages(false);
    reset(createEmptyCampaignDefaults());
  };

  const pendingTarget = formData?.targetEmail?.trim() || "";
  const isTestSend = pendingTarget.length > 0;
  const subscribersCount = statsData?.ovh.count;
  const broadcastTarget = statsData?.ovh.name
    ? `${statsData.ovh.name}@amcoeur.org`
    : "amcoeur@amcoeur.org";

  return (
    <div className={containerStyle}>
      <header className={headerStyle}>
        <div>
          <h1 className={titleStyle}>{t("emailing.composer.title")}</h1>
          <p className={subtitleStyle}>{t("emailing.composer.subtitle")}</p>
        </div>
        <div className={css({ display: "flex", gap: "1rem" })}>
          <div className={css({ display: { base: "block", lg: "none" } })}>
            <Button 
              color="secondary" 
              onClick={() => setView(view === "edit" ? "preview" : "edit")}
            >
              {view === "edit" ? <><Eye size={18} /> {t("emailing.composer.preview")}</> : <><Edit3 size={18} /> {t("emailing.composer.edit")}</>}
            </Button>
          </div>
          <Button color="secondary" onClick={handleDiscardDraft}>
            <Trash2 size={18} /> {t("emailing.composer.draft.discard")}
          </Button>
          <Button color="success" onClick={handleSubmit(onSubmit)} disabled={isSending}>
            <Send size={18} /> {t("emailing.composer.send")}
          </Button>
        </div>
      </header>

      {restoredDraft && (
        <div role="status" className={noticeStyle}>
          {t("emailing.composer.draft.restored", {
            date: new Date(restoredDraft.savedAt).toLocaleString("fr-FR"),
          })}
        </div>
      )}
      {duplicatedSubject && (
        <div role="status" className={noticeStyle}>
          {t("emailing.composer.duplicate.notice", { subject: duplicatedSubject })}
        </div>
      )}
      {missingImages && (
        <div role="alert" className={warningStyle}>
          {duplicatedSubject
            ? t("emailing.composer.duplicate.imagesWarning")
            : t("emailing.composer.draft.imagesWarning")}
        </div>
      )}
      <p className={subtitleStyle}>{t("emailing.composer.draft.autosaved")}</p>

      <div className={layoutStyle}>
        {/* Colonne ÉDITION */}
        <div className={cx(editorColumnStyle, view === "preview" && hideOnMobileStyle)}>
          <div className={cardStyle}>
            <FormInput register={register("subject")} errorMessage={errors.subject?.message ? String(errors.subject.message) : undefined}>
              {t("emailing.composer.subjectLabel")}
            </FormInput>
            <div className={fieldWithHintStyle}>
              <FormInput
                register={register("preheader")}
                placeholder={t("emailing.composer.preheaderPlaceholder")}
                errorMessage={errors.preheader?.message ? String(errors.preheader.message) : undefined}
              >
                {t("emailing.composer.preheaderLabel")}
              </FormInput>
              <span className={preheaderLength > 90 ? preheaderWarningHintStyle : preheaderLength >= 40 ? preheaderIdealHintStyle : preheaderHintStyle}>
                {t(
                  preheaderLength > 90
                    ? "emailing.composer.preheaderHintLong"
                    : preheaderLength >= 40
                      ? "emailing.composer.preheaderHintIdeal"
                      : "emailing.composer.preheaderHint",
                  { count: preheaderLength },
                )}
              </span>
            </div>
            <FormInput register={register("targetEmail")} placeholder={t("emailing.composer.testEmailPlaceholder")} errorMessage={errors.targetEmail?.message ? String(errors.targetEmail.message) : undefined}>
              {t("emailing.composer.testEmailLabel")}
            </FormInput>
          </div>

          <EmailBlocksEditor
            control={control}
            register={register}
            setValue={setValue}
            blocks={campaign.blocks || []}
            errors={errors}
          />
        </div>

        {/* Colonne PREVIEW */}
        <div className={cx(previewColumnStyle, view === "edit" && hideOnMobileStyle)}>
          <div className={previewWrapperStyle}>
            <div className={previewHeaderStyle}>{t("emailing.composer.previewTitle")}</div>
            <div className={previewScrollContainerStyle}>
              <EmailPreviewFrame 
                payload={emailPayload} 
                baseUrl={import.meta.env.VITE_API_URL || (window.location.hostname === 'localhost' ? 'http://localhost:3000' : `${window.location.origin}/api`)} 
              />
            </div>
          </div>
        </div>
      </div>

      {/* Single send-flow modal: confirmation (test vs broadcast), progress, success and error */}
      <Modal
        isVisible={isModalOpen}
        onClose={handleCloseModal}
        title={
          isSuccess
            ? t("emailing.composer.modal.successTitle")
            : sendError
              ? t("emailing.composer.modal.errorTitle")
              : t("emailing.composer.modal.title")
        }
        confirmText={
          isSuccess
            ? t("emailing.composer.modal.finish")
            : isSending
              ? t("emailing.composer.modal.sending")
              : isTestSend
                ? t("emailing.composer.modal.confirmTest")
                : t("emailing.composer.modal.confirmBroadcast")
        }
        onConfirm={isSuccess ? handleCloseModal : handleConfirmSend}
        isLoading={isSending}
        hideCancel={isSending || isSuccess}
        variant={isSuccess ? "success" : isTestSend ? "primary" : "danger"}
      >
        {isSending ? (
          <div className={css({ display: "flex", flexDirection: "column", alignItems: "center", gap: "1.5rem", padding: "1.5rem 0" })}>
            <Spinner size={64} />
            <p className={css({ textAlign: "center", color: "white!", fontWeight: "medium" })}>
              {t("emailing.composer.modal.sendingBody")}
            </p>
          </div>
        ) : isSuccess ? (
          <p>{successMessage}</p>
        ) : (
          <div className={css({ display: "flex", flexDirection: "column", gap: "1rem" })}>
            {sendError && (
              <div role="alert" className={errorBoxStyle}>
                {sendError}
              </div>
            )}
            <span className={cx(modeBadgeStyle, isTestSend ? testModeBadgeStyle : broadcastModeBadgeStyle)}>
              {isTestSend
                ? t("emailing.composer.modal.testBadge")
                : t("emailing.composer.modal.broadcastBadge")}
            </span>
            <p>
              {isTestSend
                ? t("emailing.composer.modal.testBody")
                : t("emailing.composer.modal.broadcastBody")}
            </p>
            <p>
              <strong>{t("emailing.composer.modal.recipientLabel")} :</strong>{" "}
              {isTestSend ? pendingTarget : broadcastTarget}
              {!isTestSend && (
                <>
                  {" — "}
                  {typeof subscribersCount === "number"
                    ? t("emailing.composer.modal.subscribersCount", { count: subscribersCount })
                    : t("emailing.composer.modal.subscribersUnknown")}
                </>
              )}
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}

// Styles
const noticeStyle = css({ fontSize: "sm", color: "amcoeurPale", backgroundColor: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: "10px", padding: "0.75rem 1rem" });
const warningStyle = css({ fontSize: "sm", color: "#fbbf24", backgroundColor: "rgba(245, 158, 11, 0.08)", border: "1px solid rgba(245, 158, 11, 0.3)", borderRadius: "10px", padding: "0.75rem 1rem" });
const errorBoxStyle = css({ fontSize: "sm", color: "#f87171", backgroundColor: "rgba(239, 68, 68, 0.08)", border: "1px solid rgba(239, 68, 68, 0.25)", borderRadius: "10px", padding: "0.75rem 1rem" });
const modeBadgeStyle = css({ alignSelf: "flex-start", padding: "0.15rem 0.7rem", borderRadius: "full", fontSize: "xs", fontWeight: "700", border: "1px solid transparent" });
const testModeBadgeStyle = css({ color: "#93c5fd", backgroundColor: "rgba(59, 130, 246, 0.14)", borderColor: "rgba(59, 130, 246, 0.35)" });
const broadcastModeBadgeStyle = css({ color: "#f87171", backgroundColor: "rgba(239, 68, 68, 0.2)", borderColor: "rgba(239, 68, 68, 0.5)" });
const containerStyle = css({ display: "flex", flexDirection: "column", gap: "2rem" });
const headerStyle = css({ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid rgba(255,255,255,0.05)", paddingBottom: "1.5rem" });
const titleStyle = css({ fontSize: "2xl", fontWeight: "bold", color: "white" });
const subtitleStyle = css({ color: "amcoeurPale", fontSize: "sm" });
const layoutStyle = css({ 
  display: "flex", 
  flexDirection: "column", 
  lg: { flexDirection: "row" }, 
  gap: "2rem",
  width: "100%",
  alignItems: "flex-start"
});

const editorColumnStyle = css({ 
  flex: 1, 
  display: "flex", 
  flexDirection: "column", 
  gap: "1.5rem",
  minWidth: 0
});

const previewColumnStyle = css({ 
  flex: 1, 
  position: "sticky", 
  top: "2rem", 
  height: "calc(100vh - 4rem)",
  minWidth: 0
});

const hideOnMobileStyle = css({ display: { base: "none!", lg: "flex!" } });
const cardStyle = css({ backgroundColor: "rgba(255, 255, 255, 0.02)", border: "1px solid rgba(255, 255, 255, 0.05)", borderRadius: "16px", padding: "1.5rem", display: "flex", flexDirection: "column", gap: "1rem" });
const fieldWithHintStyle = css({ display: "flex", flexDirection: "column", gap: "0.35rem" });
const preheaderHintStyle = css({ fontSize: "xs", color: "amcoeurPale" });
const preheaderIdealHintStyle = css({ fontSize: "xs", color: "#34d399" });
const preheaderWarningHintStyle = css({ fontSize: "xs", color: "#fbbf24" });

const previewWrapperStyle = css({ 
  backgroundColor: "#f0f0f0", 
  borderRadius: "16px", 
  overflow: "hidden", 
  border: "1px solid #ccc",
  width: "100%",
  height: "100%",
  display: "flex",
  flexDirection: "column"
});
const previewHeaderStyle = css({ padding: "0.5rem", textAlign: "center", fontSize: "xs", color: "#666", borderBottom: "1px solid #ddd", flexShrink: 0 });
const previewScrollContainerStyle = css({ 
  flex: 1, 
  overflowY: "auto", 
  padding: "1rem",
  "& > div": {
    margin: "0 auto",
  }
});

export default CreateCampaign;
