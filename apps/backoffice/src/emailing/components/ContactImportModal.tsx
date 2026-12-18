import { Download, FileSpreadsheet, ShieldCheck, Upload } from "lucide-react";
import { useTranslation } from "react-i18next";

import { css } from "../../../styled-system/css";
import Button from "../../global/components/atoms/Button/Button";
import Modal from "../../global/components/molecules/Modal/Modal";
import {
  CONTACTS_IMPORT_TEMPLATE_EXAMPLE_ROW,
  CONTACTS_IMPORT_TEMPLATE_HEADERS,
  downloadContactsImportTemplate,
} from "../utils/contactsImportTemplate";

type ContactImportModalProps = {
  isVisible: boolean;
  isImporting: boolean;
  onClose: () => void;
  onSelectFile: () => void;
};

const OPTIONAL_COLUMNS = [
  { key: "nom", aliases: "lastname, nom de famille" },
  { key: "prenom", aliases: "prénom, firstname" },
  { key: "telephone", aliases: "téléphone, phone, tel" },
  { key: "code_postal", aliases: "cp, zipcode, zip" },
  { key: "ville", aliases: "city, commune" },
  { key: "adresse", aliases: "address" },
] as const;

export const ContactImportModal = ({
  isVisible,
  isImporting,
  onClose,
  onSelectFile,
}: ContactImportModalProps) => {
  const { t } = useTranslation();

  return (
    <Modal
      isVisible={isVisible}
      onClose={onClose}
      title={t("emailing.contactsPage.importGuide.title")}
      onConfirm={onSelectFile}
      confirmText={t("emailing.contactsPage.importGuide.chooseFile")}
      isLoading={isImporting}
    >
      <div className={contentStyle}>
        {/* Accepted formats & delimiters */}
        <div className={infoBoxStyle}>
          <div className={sectionHeaderStyle}>
            <FileSpreadsheet size={16} color="#e11d48" />
            <strong>
              {t("emailing.contactsPage.importGuide.formatsTitle")}
            </strong>
          </div>
          <p className={sectionTextStyle}>
            {t("emailing.contactsPage.importGuide.formatsDesc")}
          </p>
        </div>

        {/* Columns specification */}
        <div className={sectionStyle}>
          <strong className={sectionTitleStyle}>
            {t("emailing.contactsPage.importGuide.columnsTitle")}
          </strong>
          <ul className={columnsListStyle}>
            <li className={columnRowStyle}>
              <span className={requiredBadgeStyle}>
                {t("emailing.contactsPage.importGuide.requiredBadge")}
              </span>
              <code className={codeStyle}>email</code>
              <span className={aliasStyle}>
                ({t("emailing.contactsPage.importGuide.emailAliases")})
              </span>
            </li>
            {OPTIONAL_COLUMNS.map((col) => (
              <li key={col.key} className={columnRowStyle}>
                <span className={optionalBadgeStyle}>
                  {t("emailing.contactsPage.importGuide.optionalBadge")}
                </span>
                <code className={codeStyle}>{col.key}</code>
                <span className={aliasStyle}>({col.aliases})</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Example snippet */}
        <div className={sectionStyle}>
          <strong className={sectionTitleStyle}>
            {t("emailing.contactsPage.importGuide.exampleTitle")}
          </strong>
          <pre className={examplePreStyle}>
            {`${CONTACTS_IMPORT_TEMPLATE_HEADERS.join(";")}\n${CONTACTS_IMPORT_TEMPLATE_EXAMPLE_ROW.join(";")}`}
          </pre>
        </div>

        {/* Behavior notes: non-destructive upsert + RGPD */}
        <div className={behaviorBoxStyle}>
          <div className={sectionHeaderStyle}>
            <ShieldCheck size={16} color="#34d399" />
            <strong>
              {t("emailing.contactsPage.importGuide.behaviorTitle")}
            </strong>
          </div>
          <ul className={behaviorListStyle}>
            <li>{t("emailing.contactsPage.importGuide.upsertNote")}</li>
            <li>{t("emailing.contactsPage.importGuide.unsubscribesNote")}</li>
          </ul>
        </div>

        {/* Template download action */}
        <div className={templateRowStyle}>
          <Button
            color="secondary"
            onClick={downloadContactsImportTemplate}
            disabled={isImporting}
          >
            <Download size={16} className={css({ marginRight: "0.45rem" })} />
            {t("emailing.contactsPage.importGuide.downloadTemplate")}
          </Button>
          <span className={templateHintStyle}>
            <Upload size={13} />
            {t("emailing.contactsPage.importGuide.readyHint")}
          </span>
        </div>
      </div>
    </Modal>
  );
};

const contentStyle = css({
  display: "flex",
  flexDirection: "column",
  gap: "0.95rem",
  maxHeight: "65vh",
  overflowY: "auto",
  paddingRight: "0.25rem",
});

const infoBoxStyle = css({
  display: "flex",
  flexDirection: "column",
  gap: "0.35rem",
  padding: "0.75rem 0.9rem",
  borderRadius: "10px",
  backgroundColor: "rgba(255, 255, 255, 0.04)",
  border: "1px solid rgba(255, 255, 255, 0.08)",
});

const sectionStyle = css({
  display: "flex",
  flexDirection: "column",
  gap: "0.45rem",
});

const sectionHeaderStyle = css({
  display: "flex",
  alignItems: "center",
  gap: "0.45rem",
  color: "white",
  fontSize: "xs",
});

const sectionTitleStyle = css({
  color: "white",
  fontSize: "xs",
});

const sectionTextStyle = css({
  fontSize: "xs",
  color: "rgba(255, 255, 255, 0.78)",
  lineHeight: "relaxed",
});

const columnsListStyle = css({
  listStyle: "none",
  margin: 0,
  padding: 0,
  display: "flex",
  flexDirection: "column",
  gap: "0.35rem",
});

const columnRowStyle = css({
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  gap: "0.45rem",
  fontSize: "xs",
});

const requiredBadgeStyle = css({
  padding: "0.1rem 0.45rem",
  borderRadius: "9999px",
  backgroundColor: "rgba(225, 29, 72, 0.22)",
  border: "1px solid rgba(225, 29, 72, 0.45)",
  color: "#fda4af",
  fontSize: "10px",
  fontWeight: "700",
  textTransform: "uppercase",
});

const optionalBadgeStyle = css({
  padding: "0.1rem 0.45rem",
  borderRadius: "9999px",
  backgroundColor: "rgba(255, 255, 255, 0.07)",
  border: "1px solid rgba(255, 255, 255, 0.14)",
  color: "rgba(255, 255, 255, 0.7)",
  fontSize: "10px",
  fontWeight: "600",
  textTransform: "uppercase",
});

const codeStyle = css({
  fontFamily: "mono",
  color: "white",
  backgroundColor: "rgba(0, 0, 0, 0.35)",
  padding: "0.1rem 0.4rem",
  borderRadius: "6px",
  fontSize: "xs",
});

const aliasStyle = css({
  color: "rgba(255, 255, 255, 0.5)",
  fontSize: "11px",
});

const examplePreStyle = css({
  margin: 0,
  padding: "0.65rem 0.8rem",
  borderRadius: "10px",
  backgroundColor: "rgba(0, 0, 0, 0.35)",
  border: "1px solid rgba(255, 255, 255, 0.08)",
  fontFamily: "mono",
  fontSize: "11px",
  color: "#e2e8f0",
  overflowX: "auto",
  whiteSpace: "pre",
  lineHeight: "relaxed",
});

const behaviorBoxStyle = css({
  display: "flex",
  flexDirection: "column",
  gap: "0.4rem",
  padding: "0.75rem 0.9rem",
  borderRadius: "10px",
  backgroundColor: "rgba(16, 185, 129, 0.08)",
  border: "1px solid rgba(16, 185, 129, 0.25)",
});

const behaviorListStyle = css({
  margin: 0,
  paddingLeft: "1.1rem",
  display: "flex",
  flexDirection: "column",
  gap: "0.3rem",
  fontSize: "xs",
  color: "rgba(255, 255, 255, 0.82)",
  lineHeight: "snug",
});

const templateRowStyle = css({
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  justifyContent: "space-between",
  gap: "0.75rem",
  paddingTop: "0.25rem",
});

const templateHintStyle = css({
  display: "inline-flex",
  alignItems: "center",
  gap: "0.35rem",
  fontSize: "11px",
  color: "rgba(255, 255, 255, 0.5)",
});
