import axios from "axios";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { css } from "../../../styled-system/css";
import Input from "../../global/components/atoms/Input/Input";
import Label from "../../global/components/atoms/Label/Label";
import Modal from "../../global/components/molecules/Modal/Modal";
import { useCreateContact, useUpdateContact } from "../hooks/useContacts";
import { EnrichedContact } from "../types";

type ContactFormValues = {
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
  zipCode: string;
  city: string;
  address: string;
};

const EMPTY_FORM: ContactFormValues = {
  email: "",
  firstName: "",
  lastName: "",
  phone: "",
  zipCode: "",
  city: "",
  address: "",
};

type ContactFormModalProps = {
  isVisible: boolean;
  contactToEdit: EnrichedContact | null;
  onClose: () => void;
};

const extractApiError = (error: unknown, fallback: string): string => {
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

export const ContactFormModal = ({
  isVisible,
  contactToEdit,
  onClose,
}: ContactFormModalProps) => {
  const { t } = useTranslation();
  const createMutation = useCreateContact();
  const updateMutation = useUpdateContact();

  const isEditMode = Boolean(contactToEdit?._id);
  const [form, setForm] = useState<ContactFormValues>(EMPTY_FORM);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (isVisible) {
      if (contactToEdit) {
        setForm({
          email: contactToEdit.email ?? "",
          firstName: contactToEdit.firstName ?? "",
          lastName: contactToEdit.lastName ?? "",
          phone: contactToEdit.phone ?? "",
          zipCode: contactToEdit.zipCode ?? "",
          city: contactToEdit.city ?? "",
          address: contactToEdit.address ?? "",
        });
      } else {
        setForm(EMPTY_FORM);
      }
      setErrorMessage(null);
      createMutation.reset();
      updateMutation.reset();
    }
  }, [isVisible, contactToEdit]);

  const isPending = createMutation.isPending || updateMutation.isPending;

  const handleFieldChange = (field: keyof ContactFormValues, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    if (errorMessage) {
      setErrorMessage(null);
    }
  };

  const handleConfirm = () => {
    if (!form.email.trim()) {
      return;
    }

    setErrorMessage(null);

    if (isEditMode && contactToEdit?._id) {
      updateMutation.mutate(
        {
          id: contactToEdit._id,
          data: {
            email: form.email.trim(),
            firstName: form.firstName.trim(),
            lastName: form.lastName.trim(),
            phone: form.phone.trim(),
            zipCode: form.zipCode.trim(),
            city: form.city.trim(),
            address: form.address.trim(),
          },
        },
        {
          onSuccess: () => onClose(),
          onError: (error) =>
            setErrorMessage(
              extractApiError(
                error,
                t("emailing.contactsPage.formModal.genericError"),
              ),
            ),
        },
      );
      return;
    }

    createMutation.mutate(
      {
        email: form.email.trim(),
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        phone: form.phone.trim(),
        zipCode: form.zipCode.trim(),
        city: form.city.trim(),
        address: form.address.trim(),
      },
      {
        onSuccess: () => onClose(),
        onError: (error) =>
          setErrorMessage(
            extractApiError(
              error,
              t("emailing.contactsPage.formModal.genericError"),
            ),
          ),
      },
    );
  };

  return (
    <Modal
      isVisible={isVisible}
      onClose={onClose}
      title={
        isEditMode
          ? t("emailing.contactsPage.formModal.editTitle")
          : t("emailing.contactsPage.formModal.createTitle")
      }
      onConfirm={handleConfirm}
      confirmText={
        isEditMode
          ? t("emailing.contactsPage.formModal.editConfirm")
          : t("emailing.contactsPage.formModal.createConfirm")
      }
      isLoading={isPending}
      confirmDisabled={!form.email.trim()}
    >
      <div className={formStyle}>
        {errorMessage && (
          <div className={errorBoxStyle} role="alert">
            {errorMessage}
          </div>
        )}

        <div>
          <Label htmlFor="contact-form-email">
            {t("emailing.contactsPage.formModal.emailLabel")}
          </Label>
          <Input
            id="contact-form-email"
            type="email"
            value={form.email}
            onChange={(e) => handleFieldChange("email", e.currentTarget.value)}
            placeholder={t("emailing.contactsPage.formModal.emailPlaceholder")}
            disabled={isPending}
          />
        </div>

        <div className={rowStyle}>
          <div className={css({ flex: 1 })}>
            <Label htmlFor="contact-form-firstName">
              {t("emailing.contactsPage.formModal.firstNameLabel")}
            </Label>
            <Input
              id="contact-form-firstName"
              value={form.firstName}
              onChange={(e) =>
                handleFieldChange("firstName", e.currentTarget.value)
              }
              disabled={isPending}
            />
          </div>
          <div className={css({ flex: 1 })}>
            <Label htmlFor="contact-form-lastName">
              {t("emailing.contactsPage.formModal.lastNameLabel")}
            </Label>
            <Input
              id="contact-form-lastName"
              value={form.lastName}
              onChange={(e) =>
                handleFieldChange("lastName", e.currentTarget.value)
              }
              disabled={isPending}
            />
          </div>
        </div>

        <div className={rowStyle}>
          <div className={css({ flex: 1 })}>
            <Label htmlFor="contact-form-phone">
              {t("emailing.contactsPage.formModal.phoneLabel")}
            </Label>
            <Input
              id="contact-form-phone"
              value={form.phone}
              onChange={(e) => handleFieldChange("phone", e.currentTarget.value)}
              disabled={isPending}
            />
          </div>
          <div className={css({ flex: 1 })}>
            <Label htmlFor="contact-form-zipCode">
              {t("emailing.contactsPage.formModal.zipCodeLabel")}
            </Label>
            <Input
              id="contact-form-zipCode"
              value={form.zipCode}
              onChange={(e) =>
                handleFieldChange("zipCode", e.currentTarget.value)
              }
              disabled={isPending}
            />
          </div>
        </div>

        <div className={rowStyle}>
          <div className={css({ flex: 1 })}>
            <Label htmlFor="contact-form-city">
              {t("emailing.contactsPage.formModal.cityLabel")}
            </Label>
            <Input
              id="contact-form-city"
              value={form.city}
              onChange={(e) => handleFieldChange("city", e.currentTarget.value)}
              disabled={isPending}
            />
          </div>
        </div>

        <div>
          <Label htmlFor="contact-form-address">
            {t("emailing.contactsPage.formModal.addressLabel")}
          </Label>
          <Input
            id="contact-form-address"
            value={form.address}
            onChange={(e) =>
              handleFieldChange("address", e.currentTarget.value)
            }
            disabled={isPending}
          />
        </div>
      </div>
    </Modal>
  );
};

const formStyle = css({
  display: "flex",
  flexDirection: "column",
  gap: "0.9rem",
});

const rowStyle = css({
  display: "flex",
  gap: "0.85rem",
});

const errorBoxStyle = css({
  padding: "0.7rem 0.9rem",
  borderRadius: "10px",
  backgroundColor: "rgba(239, 68, 68, 0.1)",
  border: "1px solid rgba(239, 68, 68, 0.3)",
  color: "#f87171",
  fontSize: "xs",
});
