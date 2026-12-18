import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { css } from "../../../styled-system/css";
import Button from "../../global/components/atoms/Button/Button";
import Modal from "../../global/components/molecules/Modal/Modal";
import { SyncJobStatus } from "../types";
import { SyncProgress } from "./SyncProgress";

type RgpdAlertBannerProps = {
  unsubscribedInOvh: string[];
  isPurging: boolean;
  purgeErrorMessage: string | null;
  alreadyCleanNotice: boolean;
  activePurgeJobId: string | null;
  purgeJobStatus: SyncJobStatus | null;
  onConfirmPurge: () => void;
  onClosePurgeStatus: () => void;
};

/**
 * Prominent RGPD alert banner displayed whenever blacklisted emails are present on OVH.
 * Allows inspecting the exact offending email list and triggering a targeted one-click purge.
 */
export const RgpdAlertBanner = ({
  unsubscribedInOvh,
  isPurging,
  purgeErrorMessage,
  alreadyCleanNotice,
  activePurgeJobId,
  purgeJobStatus,
  onConfirmPurge,
  onClosePurgeStatus,
}: RgpdAlertBannerProps) => {
  const { t } = useTranslation();
  const [showEmailList, setShowEmailList] = useState(false);
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);

  const count = unsubscribedInOvh.length;
  const hasActivePurge = !!activePurgeJobId;

  if (count === 0 && !hasActivePurge && !alreadyCleanNotice) {
    return null;
  }

  const handleConfirm = () => {
    setIsConfirmModalOpen(false);
    onConfirmPurge();
  };

  if (count === 0 && !hasActivePurge && alreadyCleanNotice) {
    return (
      <div role="status" className={successBannerStyle}>
        <CheckCircle2 size={20} className={css({ color: "#34d399", flexShrink: 0 })} />
        <span>{t("emailing.rgpdBanner.alreadyClean")}</span>
      </div>
    );
  }

  return (
    <section role="alert" className={bannerContainerStyle}>
      <div className={bannerHeaderStyle}>
        <div className={bannerTitleGroupStyle}>
          <div className={alertIconWrapperStyle}>
            <ShieldAlert size={22} color="#f87171" />
          </div>
          <div className={css({ display: "flex", flexDirection: "column", gap: "0.25rem" })}>
            <h2 className={bannerTitleStyle}>
              {count > 0
                ? t("emailing.rgpdBanner.title", { count })
                : t("emailing.rgpdBanner.purgeSuccess", {
                    removed: purgeJobStatus?.removed ?? 0,
                  })}
            </h2>
            {count > 0 && (
              <p className={bannerDescStyle}>{t("emailing.rgpdBanner.description")}</p>
            )}
          </div>
        </div>

        {count > 0 && !hasActivePurge && (
          <div className={bannerActionsStyle}>
            <button
              type="button"
              onClick={() => setShowEmailList((prev) => !prev)}
              className={toggleListButtonStyle}
            >
              {showEmailList ? (
                <>
                  <ChevronUp size={16} />
                  <span>{t("emailing.rgpdBanner.hideEmails")}</span>
                </>
              ) : (
                <>
                  <ChevronDown size={16} />
                  <span>{t("emailing.rgpdBanner.showEmails", { count })}</span>
                </>
              )}
            </button>

            <Button
              color="danger"
              onClick={() => setIsConfirmModalOpen(true)}
              disabled={isPurging}
            >
              <Trash2 size={16} className={css({ marginRight: "0.5rem" })} />
              {isPurging
                ? t("emailing.rgpdBanner.purgingButton")
                : t("emailing.rgpdBanner.purgeButton")}
            </Button>
          </div>
        )}
      </div>

      {showEmailList && count > 0 && (
        <ul className={emailListStyle}>
          {unsubscribedInOvh.map((email) => (
            <li key={email} className={emailItemStyle}>
              {email}
            </li>
          ))}
        </ul>
      )}

      {purgeErrorMessage && (
        <div className={errorMessageStyle}>{purgeErrorMessage}</div>
      )}

      {hasActivePurge && (
        <SyncProgress
          jobStatus={purgeJobStatus}
          onClose={onClosePurgeStatus}
        />
      )}

      <Modal
        isVisible={isConfirmModalOpen}
        onClose={() => setIsConfirmModalOpen(false)}
        title={t("emailing.rgpdBanner.modalTitle")}
        onConfirm={handleConfirm}
        confirmText={t("emailing.rgpdBanner.modalConfirm", { count })}
        isLoading={isPurging}
        variant="danger"
      >
        <div className={css({ display: "flex", flexDirection: "column", gap: "1rem" })}>
          <p>{t("emailing.rgpdBanner.modalBody", { count })}</p>
          <ul className={modalEmailPreviewStyle}>
            {unsubscribedInOvh.map((email) => (
              <li key={email}>{email}</li>
            ))}
          </ul>
          <p className={css({ fontSize: "xs", fontStyle: "italic", color: "rgba(255,255,255,0.5)" })}>
            {t("emailing.rgpdBanner.modalHint")}
          </p>
        </div>
      </Modal>
    </section>
  );
};

const bannerContainerStyle = css({
  backgroundColor: "rgba(239, 68, 68, 0.08)",
  border: "1px solid rgba(239, 68, 68, 0.4)",
  borderLeft: "4px solid #ef4444",
  borderRadius: "16px",
  padding: "1.25rem 1.5rem",
  display: "flex",
  flexDirection: "column",
  gap: "1rem",
});

const successBannerStyle = css({
  backgroundColor: "rgba(16, 185, 129, 0.08)",
  border: "1px solid rgba(16, 185, 129, 0.3)",
  borderRadius: "12px",
  padding: "0.9rem 1.25rem",
  display: "flex",
  alignItems: "center",
  gap: "0.75rem",
  fontSize: "sm",
  color: "#6ee7b7",
});

const bannerHeaderStyle = css({
  display: "flex",
  flexDirection: "column",
  justifyContent: "space-between",
  alignItems: "flex-start",
  gap: "1rem",
  lg: {
    flexDirection: "row",
    alignItems: "center",
  },
});

const bannerTitleGroupStyle = css({
  display: "flex",
  alignItems: "flex-start",
  gap: "0.9rem",
});

const alertIconWrapperStyle = css({
  backgroundColor: "rgba(239, 68, 68, 0.15)",
  padding: "0.6rem",
  borderRadius: "12px",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  flexShrink: 0,
});

const bannerTitleStyle = css({
  fontSize: "md",
  fontWeight: "bold",
  color: "#fca5a5",
});

const bannerDescStyle = css({
  fontSize: "sm",
  color: "rgba(255, 255, 255, 0.72)",
  lineHeight: "relaxed",
});

const bannerActionsStyle = css({
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  gap: "0.75rem",
  flexShrink: 0,
});

const toggleListButtonStyle = css({
  display: "inline-flex",
  alignItems: "center",
  gap: "0.4rem",
  padding: "0.55rem 0.9rem",
  borderRadius: "10px",
  border: "1px solid rgba(255, 255, 255, 0.15)",
  backgroundColor: "rgba(255, 255, 255, 0.04)",
  color: "white",
  fontSize: "xs",
  fontWeight: "600",
  cursor: "pointer",
  transition: "background 0.2s",
  "&:hover": {
    backgroundColor: "rgba(255, 255, 255, 0.1)",
  },
});

const emailListStyle = css({
  maxHeight: "180px",
  overflowY: "auto",
  backgroundColor: "rgba(0, 0, 0, 0.25)",
  border: "1px solid rgba(239, 68, 68, 0.25)",
  borderRadius: "12px",
  padding: "0.75rem 1rem",
  display: "flex",
  flexWrap: "wrap",
  gap: "0.5rem",
  listStyle: "none",
});

const emailItemStyle = css({
  fontSize: "xs",
  color: "#fecaca",
  backgroundColor: "rgba(239, 68, 68, 0.15)",
  border: "1px solid rgba(239, 68, 68, 0.3)",
  borderRadius: "8px",
  padding: "0.25rem 0.6rem",
  fontFamily: "monospace",
});

const modalEmailPreviewStyle = css({
  maxHeight: "160px",
  overflowY: "auto",
  backgroundColor: "rgba(0, 0, 0, 0.3)",
  border: "1px solid rgba(255, 255, 255, 0.08)",
  borderRadius: "10px",
  padding: "0.75rem 1rem",
  fontSize: "xs",
  fontFamily: "monospace",
  color: "#fca5a5",
  display: "flex",
  flexDirection: "column",
  gap: "0.3rem",
  listStyle: "none",
});

const errorMessageStyle = css({
  fontSize: "xs",
  color: "#fca5a5",
  backgroundColor: "rgba(239, 68, 68, 0.15)",
  borderRadius: "8px",
  padding: "0.5rem 0.75rem",
});
