import axios from "axios";
import { AlertTriangle } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { css } from "../../../styled-system/css";
import Input from "../../global/components/atoms/Input/Input";
import Label from "../../global/components/atoms/Label/Label";
import Modal from "../../global/components/molecules/Modal/Modal";
import { useAddOvhSubscriber } from "../hooks/useContacts";
import {
  AddOvhSubscriberConflictResponse,
  AddOvhSubscriberResponse,
} from "../types";

type AddOvhSubscriberModalProps = {
  isVisible: boolean;
  onClose: () => void;
  onAdded: (response: AddOvhSubscriberResponse) => void;
};

const isUnsubscribedConflict = (
  data: unknown,
): data is AddOvhSubscriberConflictResponse => {
  if (typeof data !== "object" || data === null) {
    return false;
  }
  const candidate = data as Record<string, unknown>;
  return (
    candidate.code === "EMAIL_UNSUBSCRIBED" &&
    typeof candidate.message === "string" &&
    typeof candidate.unsubscribedAt === "string"
  );
};

const extractApiErrorMessage = (error: unknown, fallback: string): string => {
  if (axios.isAxiosError(error)) {
    const data: unknown = error.response?.data;
    if (typeof data === "string" && data.trim()) {
      return data;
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
  return fallback;
};

export const AddOvhSubscriberModal = ({
  isVisible,
  onClose,
  onAdded,
}: AddOvhSubscriberModalProps) => {
  const { t } = useTranslation();
  const addMutation = useAddOvhSubscriber();

  const [email, setEmail] = useState("");
  const [unsubscribedConflict, setUnsubscribedConflict] =
    useState<AddOvhSubscriberConflictResponse | null>(null);
  const [allowOverride, setAllowOverride] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isVisible) {
      setEmail("");
      setUnsubscribedConflict(null);
      setAllowOverride(false);
      setErrorMessage(null);
      addMutation.reset();
    }
  }, [isVisible]);

  const handleEmailChange = (value: string) => {
    setEmail(value);
    if (unsubscribedConflict) {
      setUnsubscribedConflict(null);
      setAllowOverride(false);
    }
    if (errorMessage) {
      setErrorMessage(null);
    }
  };

  const handleConfirm = () => {
    const trimmed = email.trim();
    if (!trimmed) {
      return;
    }
    if (unsubscribedConflict && !allowOverride) {
      return;
    }

    setErrorMessage(null);
    addMutation.mutate(
      {
        email: trimmed,
        allowUnsubscribedOverride: allowOverride,
      },
      {
        onSuccess: (response) => {
          onAdded(response);
          onClose();
        },
        onError: (error) => {
          if (
            axios.isAxiosError(error) &&
            error.response?.status === 409 &&
            isUnsubscribedConflict(error.response.data)
          ) {
            setUnsubscribedConflict(error.response.data);
            setAllowOverride(false);
            return;
          }
          setErrorMessage(
            extractApiErrorMessage(
              error,
              t("emailing.ovhPage.feedback.genericError"),
            ),
          );
        },
      },
    );
  };

  const formattedUnsubscribedDate = unsubscribedConflict
    ? new Date(unsubscribedConflict.unsubscribedAt).toLocaleDateString("fr-FR")
    : "";

  const isConfirmDisabled =
    !email.trim() || (Boolean(unsubscribedConflict) && !allowOverride);

  return (
    <Modal
      isVisible={isVisible}
      onClose={onClose}
      title={t("emailing.ovhPage.addModal.title")}
      onConfirm={handleConfirm}
      confirmText={
        unsubscribedConflict
          ? t("emailing.ovhPage.addModal.confirmOverride")
          : t("emailing.ovhPage.addModal.confirm")
      }
      variant={unsubscribedConflict ? "danger" : "primary"}
      isLoading={addMutation.isPending}
      confirmDisabled={isConfirmDisabled}
    >
      <div className={formStyle}>
        <div>
          <Label htmlFor="add-ovh-subscriber-email">
            {t("emailing.ovhPage.addModal.emailLabel")}
          </Label>
          <Input
            id="add-ovh-subscriber-email"
            type="email"
            value={email}
            onChange={(e) => handleEmailChange(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !isConfirmDisabled && !addMutation.isPending) {
                e.preventDefault();
                handleConfirm();
              }
            }}
            placeholder={t("emailing.ovhPage.addModal.emailPlaceholder")}
            disabled={addMutation.isPending}
          />
        </div>

        {unsubscribedConflict && (
          <div className={rgpdWarningStyle} role="alert">
            <div className={rgpdWarningHeaderStyle}>
              <AlertTriangle size={18} />
              <strong>
                {t("emailing.ovhPage.addModal.unsubscribedWarningTitle")}
              </strong>
            </div>
            <p className={rgpdWarningBodyStyle}>
              {t("emailing.ovhPage.addModal.unsubscribedWarningBody", {
                date: formattedUnsubscribedDate,
              })}
            </p>
            <label className={overrideLabelStyle}>
              <input
                type="checkbox"
                checked={allowOverride}
                onChange={(e) => setAllowOverride(e.currentTarget.checked)}
                disabled={addMutation.isPending}
              />
              <span>{t("emailing.ovhPage.addModal.overrideCheckbox")}</span>
            </label>
          </div>
        )}

        {errorMessage && (
          <div className={errorStyle} role="alert">
            {errorMessage}
          </div>
        )}
      </div>
    </Modal>
  );
};

const formStyle = css({
  display: "flex",
  flexDirection: "column",
  gap: "1rem",
});

const rgpdWarningStyle = css({
  display: "flex",
  flexDirection: "column",
  gap: "0.75rem",
  padding: "1rem",
  borderRadius: "12px",
  backgroundColor: "rgba(239, 68, 68, 0.12)",
  border: "1px solid rgba(239, 68, 68, 0.4)",
  color: "#fecaca",
});

const rgpdWarningHeaderStyle = css({
  display: "flex",
  alignItems: "center",
  gap: "0.5rem",
  color: "#f87171",
  fontSize: "sm",
});

const rgpdWarningBodyStyle = css({
  fontSize: "xs",
  lineHeight: "relaxed",
  color: "rgba(255, 255, 255, 0.85)",
});

const overrideLabelStyle = css({
  display: "flex",
  alignItems: "flex-start",
  gap: "0.6rem",
  fontSize: "xs",
  color: "white",
  cursor: "pointer",
  lineHeight: "snug",
  "& input": {
    marginTop: "2px",
    accentColor: "#e11d48",
    cursor: "pointer",
  },
});

const errorStyle = css({
  padding: "0.75rem 1rem",
  borderRadius: "10px",
  backgroundColor: "rgba(239, 68, 68, 0.1)",
  border: "1px solid rgba(239, 68, 68, 0.3)",
  color: "#f87171",
  fontSize: "xs",
});
