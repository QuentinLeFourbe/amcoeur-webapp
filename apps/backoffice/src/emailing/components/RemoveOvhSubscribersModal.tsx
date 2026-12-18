import { useTranslation } from "react-i18next";

import { css } from "../../../styled-system/css";
import Modal from "../../global/components/molecules/Modal/Modal";

type RemoveOvhSubscribersModalProps = {
  emails: string[];
  isLoading: boolean;
  onClose: () => void;
  onConfirm: () => void;
};

/**
 * Confirmation modal before unsubscribing one or more OVH mailing-list addresses.
 * Always removes the selected emails from OVH and adds them to the RGPD blacklist.
 */
export const RemoveOvhSubscribersModal = ({
  emails,
  isLoading,
  onClose,
  onConfirm,
}: RemoveOvhSubscribersModalProps) => {
  const { t } = useTranslation();

  const isVisible = emails.length > 0;
  const title =
    emails.length === 1
      ? t("emailing.ovhPage.removeModal.singleTitle")
      : t("emailing.ovhPage.removeModal.bulkTitle", { count: emails.length });

  return (
    <Modal
      isVisible={isVisible}
      onClose={onClose}
      title={title}
      onConfirm={onConfirm}
      confirmText={t("emailing.ovhPage.removeModal.confirm")}
      variant="danger"
      isLoading={isLoading}
    >
      <div className={contentStyle}>
        {emails.length === 1 ? (
          <div className={singleEmailBoxStyle}>{emails[0]}</div>
        ) : (
          <ul className={emailsListStyle}>
            {emails.map((email) => (
              <li key={email} className={emailItemStyle}>
                {email}
              </li>
            ))}
          </ul>
        )}

        <p className={descriptionStyle}>
          {t("emailing.ovhPage.removeModal.description")}
        </p>
        <p className={hintStyle}>{t("emailing.ovhPage.removeModal.hint")}</p>
      </div>
    </Modal>
  );
};

const contentStyle = css({
  display: "flex",
  flexDirection: "column",
  gap: "0.9rem",
});

const singleEmailBoxStyle = css({
  padding: "0.75rem 1rem",
  borderRadius: "10px",
  backgroundColor: "rgba(255, 255, 255, 0.04)",
  border: "1px solid rgba(255, 255, 255, 0.08)",
  color: "white",
  fontFamily: "mono",
  fontSize: "sm",
  wordBreak: "break-all",
});

const emailsListStyle = css({
  listStyle: "none",
  margin: 0,
  padding: "0.5rem 0.75rem",
  maxHeight: "140px",
  overflowY: "auto",
  borderRadius: "10px",
  backgroundColor: "rgba(0, 0, 0, 0.25)",
  border: "1px solid rgba(255, 255, 255, 0.08)",
  display: "flex",
  flexDirection: "column",
  gap: "0.35rem",
});

const emailItemStyle = css({
  fontFamily: "mono",
  fontSize: "xs",
  color: "rgba(255, 255, 255, 0.85)",
  wordBreak: "break-all",
});

const descriptionStyle = css({
  fontSize: "sm",
  color: "rgba(255, 255, 255, 0.85)",
  lineHeight: "snug",
});

const hintStyle = css({
  fontSize: "xs",
  color: "rgba(255, 255, 255, 0.5)",
  lineHeight: "snug",
});
