import axios from "axios";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { css } from "../../../styled-system/css";
import Input from "../../global/components/atoms/Input/Input";
import Label from "../../global/components/atoms/Label/Label";
import Modal from "../../global/components/molecules/Modal/Modal";
import { useAddUnsubscribe } from "../hooks/useContacts";
import { AddUnsubscribeResponse } from "../types";

type AddUnsubscribeModalProps = {
  isVisible: boolean;
  onClose: () => void;
  onAdded: (response: AddUnsubscribeResponse) => void;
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

export const AddUnsubscribeModal = ({
  isVisible,
  onClose,
  onAdded,
}: AddUnsubscribeModalProps) => {
  const { t } = useTranslation();
  const addMutation = useAddUnsubscribe();

  const [email, setEmail] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isVisible) {
      setEmail("");
      setErrorMessage(null);
      addMutation.reset();
    }
  }, [isVisible]);

  const handleConfirm = () => {
    const trimmed = email.trim();
    if (!trimmed) {
      return;
    }

    setErrorMessage(null);
    addMutation.mutate(
      { email: trimmed },
      {
        onSuccess: (response) => {
          onAdded(response);
          onClose();
        },
        onError: (error) => {
          setErrorMessage(
            extractApiErrorMessage(
              error,
              t("emailing.unsubscribesPage.feedback.genericError"),
            ),
          );
        },
      },
    );
  };

  return (
    <Modal
      isVisible={isVisible}
      onClose={onClose}
      title={t("emailing.unsubscribesPage.addModal.title")}
      onConfirm={handleConfirm}
      confirmText={t("emailing.unsubscribesPage.addModal.confirm")}
      variant="danger"
      isLoading={addMutation.isPending}
      confirmDisabled={!email.trim()}
    >
      <div className={formStyle}>
        <div>
          <Label htmlFor="add-unsubscribe-email">
            {t("emailing.unsubscribesPage.addModal.emailLabel")}
          </Label>
          <Input
            id="add-unsubscribe-email"
            type="email"
            value={email}
            onChange={(e) => {
              setEmail(e.currentTarget.value);
              if (errorMessage) {
                setErrorMessage(null);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && email.trim() && !addMutation.isPending) {
                e.preventDefault();
                handleConfirm();
              }
            }}
            placeholder={t("emailing.unsubscribesPage.addModal.emailPlaceholder")}
            disabled={addMutation.isPending}
          />
        </div>

        <p className={hintStyle}>
          {t("emailing.unsubscribesPage.addModal.hint")}
        </p>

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
  gap: "0.9rem",
});

const hintStyle = css({
  fontSize: "xs",
  color: "rgba(255, 255, 255, 0.55)",
  lineHeight: "relaxed",
});

const errorStyle = css({
  padding: "0.75rem 1rem",
  borderRadius: "10px",
  backgroundColor: "rgba(239, 68, 68, 0.1)",
  border: "1px solid rgba(239, 68, 68, 0.3)",
  color: "#f87171",
  fontSize: "xs",
});
