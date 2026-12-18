import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { css, cx } from "../../../styled-system/css";
import Modal from "../../global/components/molecules/Modal/Modal";

type RemoveOvhSubscribersModalProps = {
  emails: string[];
  isLoading: boolean;
  onClose: () => void;
  onConfirm: (addToUnsubscribes: boolean) => void;
};

export const RemoveOvhSubscribersModal = ({
  emails,
  isLoading,
  onClose,
  onConfirm,
}: RemoveOvhSubscribersModalProps) => {
  const { t } = useTranslation();
  const [addToUnsubscribes, setAddToUnsubscribes] = useState(false);

  // Reset mode to OVH-only whenever a new removal target is opened
  useEffect(() => {
    if (emails.length > 0) {
      setAddToUnsubscribes(false);
    }
  }, [emails]);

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
      onConfirm={() => onConfirm(addToUnsubscribes)}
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

        <div className={optionsGroupStyle} role="radiogroup">
          <label
            className={cx(
              optionCardStyle,
              !addToUnsubscribes && optionCardActiveStyle,
            )}
          >
            <input
              type="radio"
              name="ovh-remove-mode"
              checked={!addToUnsubscribes}
              onChange={() => setAddToUnsubscribes(false)}
              disabled={isLoading}
            />
            <div className={optionTextStyle}>
              <strong>{t("emailing.ovhPage.removeModal.ovhOnlyTitle")}</strong>
              <span>{t("emailing.ovhPage.removeModal.ovhOnlyDesc")}</span>
            </div>
          </label>

          <label
            className={cx(
              optionCardStyle,
              addToUnsubscribes && optionCardDangerActiveStyle,
            )}
          >
            <input
              type="radio"
              name="ovh-remove-mode"
              checked={addToUnsubscribes}
              onChange={() => setAddToUnsubscribes(true)}
              disabled={isLoading}
            />
            <div className={optionTextStyle}>
              <strong>{t("emailing.ovhPage.removeModal.blacklistTitle")}</strong>
              <span>{t("emailing.ovhPage.removeModal.blacklistDesc")}</span>
            </div>
          </label>
        </div>
      </div>
    </Modal>
  );
};

const contentStyle = css({
  display: "flex",
  flexDirection: "column",
  gap: "1rem",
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

const optionsGroupStyle = css({
  display: "flex",
  flexDirection: "column",
  gap: "0.75rem",
});

const optionCardStyle = css({
  display: "flex",
  alignItems: "flex-start",
  gap: "0.75rem",
  padding: "0.9rem 1rem",
  borderRadius: "12px",
  border: "1px solid rgba(255, 255, 255, 0.1)",
  backgroundColor: "rgba(255, 255, 255, 0.03)",
  cursor: "pointer",
  transition: "all 0.2s",
  "& input": {
    marginTop: "3px",
    accentColor: "#e11d48",
    cursor: "pointer",
  },
  "&:hover": {
    backgroundColor: "rgba(255, 255, 255, 0.06)",
  },
});

const optionCardActiveStyle = css({
  borderColor: "rgba(255, 255, 255, 0.35)",
  backgroundColor: "rgba(255, 255, 255, 0.08)",
});

const optionCardDangerActiveStyle = css({
  borderColor: "rgba(239, 68, 68, 0.55)",
  backgroundColor: "rgba(239, 68, 68, 0.12)",
});

const optionTextStyle = css({
  display: "flex",
  flexDirection: "column",
  gap: "0.25rem",
  "& strong": {
    color: "white",
    fontSize: "sm",
  },
  "& span": {
    color: "rgba(255, 255, 255, 0.65)",
    fontSize: "xs",
    lineHeight: "snug",
  },
});
