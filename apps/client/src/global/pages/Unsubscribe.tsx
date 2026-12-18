import { UnsubscribeFormData, unsubscribeSchema } from "@amcoeur/types";
import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useRef, useState } from "react";
import ReCAPTCHA from "react-google-recaptcha";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";

import { css } from "../../../styled-system/css";
import { unsubscribeEmail } from "../api/emails";
import Button from "../components/atoms/Button/Button";
import Captcha from "../components/atoms/Captcha/Captcha";
import Form from "../components/atoms/Form/Form";
import FormRow from "../components/atoms/Form/FormRow";
import FormInput from "../components/molecules/Form/FormInput";

function Unsubscribe() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const emailFromQuery = searchParams.get("email")?.trim() ?? "";

  const {
    register,
    formState: { errors, isSubmitting },
    handleSubmit,
    setValue,
    reset,
  } = useForm<UnsubscribeFormData>({
    resolver: zodResolver(unsubscribeSchema),
    defaultValues: {
      email: emailFromQuery,
      token: "",
    },
  });

  const [displayConfirmation, setDisplayConfirmation] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const recaptchaRef = useRef<ReCAPTCHA>(null);

  useEffect(() => {
    register("token", { required: true });
  }, [register]);

  useEffect(() => {
    if (emailFromQuery) {
      setValue("email", emailFromQuery);
    }
  }, [emailFromQuery, setValue]);

  const onSubmit = async (data: UnsubscribeFormData) => {
    setErrorMessage(null);
    setDisplayConfirmation(false);

    try {
      await unsubscribeEmail(data);
      reset({ email: "", token: "" });
      setDisplayConfirmation(true);
      recaptchaRef.current?.reset();
    } catch {
      setErrorMessage(t("unsubscribe.errorGeneric"));
      setValue("token", "");
      recaptchaRef.current?.reset();
    }
  };

  return (
    <div
      className={css({
        display: "flex",
        flexDir: "column",
        alignItems: "center",
        margin: "10vh 1rem 1rem 1rem",
        gap: "16px",
      })}
    >
      <h1
        className={css({
          fontSize: "2xl",
        })}
      >
        {t("unsubscribe.title")}
      </h1>
      <Form onSubmit={handleSubmit(onSubmit)}>
        <FormRow>
          <FormInput
            {...register("email")}
            errorMessage={errors?.email?.message?.toString()}
            placeholder={t("unsubscribe.emailPlaceholder")}
          >
            {""}
          </FormInput>
        </FormRow>

        <FormRow>
          <Captcha
            ref={recaptchaRef}
            setFormValue={(value: string): void => setValue("token", value)}
            errorMessage={errors?.token?.message?.toString()}
          />
        </FormRow>

        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? t("unsubscribe.submitting") : t("unsubscribe.submit")}
        </Button>
      </Form>
      {displayConfirmation && (
        <FormRow>
          <p role="status">{t("unsubscribe.confirmation")}</p>
        </FormRow>
      )}
      {errorMessage && (
        <FormRow>
          <p
            role="alert"
            className={css({
              color: "#dc2626",
              fontWeight: "medium",
              textAlign: "center",
            })}
          >
            {errorMessage}
          </p>
        </FormRow>
      )}
    </div>
  );
}

export default Unsubscribe;
