import { ArrowRight, ChevronDown, ChevronUp } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { css, cx } from "../../../styled-system/css";
import Button from "../../global/components/atoms/Button/Button";
import {
  OvhOnlyAction,
  SyncOptions,
  SyncPreviewBuckets,
  SyncSummary,
} from "../types";

type BucketKey = keyof SyncPreviewBuckets;

type SyncPreviewProps = {
  summary: SyncSummary;
  buckets: SyncPreviewBuckets;
  options: SyncOptions;
  onChangeOptions: (next: SyncOptions) => void;
  onLaunch: () => void;
  onCancel: () => void;
  isLoading: boolean;
};

type BucketTone = "success" | "danger" | "warning" | "neutral";

const BUCKET_CONFIG: Array<{ key: BucketKey; tone: BucketTone }> = [
  { key: "toAdd", tone: "success" },
  { key: "unsubscribedToRemove", tone: "danger" },
  { key: "ovhOnly", tone: "warning" },
  { key: "ignoredUnsubscribed", tone: "neutral" },
  { key: "invalidLocalContacts", tone: "neutral" },
];

const OVH_ONLY_CHOICES: Array<{ value: OvhOnlyAction; labelKey: string }> = [
  { value: "ignore", labelKey: "emailing.syncCenter.options.ovhOnlyIgnore" },
  {
    value: "repatriate_to_local",
    labelKey: "emailing.syncCenter.options.ovhOnlyRepatriate",
  },
  {
    value: "remove_from_ovh",
    labelKey: "emailing.syncCenter.options.ovhOnlyRemove",
  },
];

export const SyncPreview = ({
  summary,
  buckets,
  options,
  onChangeOptions,
  onLaunch,
  onCancel,
  isLoading,
}: SyncPreviewProps) => {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState<Partial<Record<BucketKey, boolean>>>(
    {},
  );

  const toggleBucket = (key: BucketKey) => {
    setExpanded((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const plannedActionsCount =
    (options.addLocalContacts ? buckets.toAdd.length : 0) +
    (options.removeUnsubscribed ? buckets.unsubscribedToRemove.length : 0) +
    (options.ovhOnlyAction !== "ignore" ? buckets.ovhOnly.length : 0);

  return (
    <div className={syncPreviewBoxStyle}>
      <h3 className={titleStyle}>{t("emailing.syncCenter.previewTitle")}</h3>

      {/* Summary & expandable nominative buckets */}
      <div className={bucketsContainerStyle}>
        <div className={alreadySyncedRowStyle}>
          <span>{t("emailing.syncCenter.alreadySynced")}</span>
          <span className={css({ fontWeight: "bold", color: "white" })}>
            {summary.alreadyInOvhCount}
          </span>
        </div>

        {BUCKET_CONFIG.map(({ key, tone }) => {
          const emails = buckets[key];
          const isOpen = Boolean(expanded[key]);
          return (
            <div key={key} className={bucketCardStyle}>
              <div className={bucketHeaderStyle}>
                <div className={bucketLabelGroupStyle}>
                  <span
                    className={cx(
                      bucketCountBadgeStyle,
                      getToneBadgeStyle(tone, emails.length),
                    )}
                  >
                    {emails.length}
                  </span>
                  <span className={bucketLabelStyle}>
                    {t(`emailing.syncCenter.buckets.${key}`)}
                  </span>
                </div>

                {emails.length > 0 && (
                  <button
                    type="button"
                    onClick={() => toggleBucket(key)}
                    className={toggleButtonStyle}
                    aria-expanded={isOpen}
                  >
                    {isOpen ? (
                      <>
                        <ChevronUp size={14} />
                        <span>{t("emailing.syncCenter.toggleList.hide")}</span>
                      </>
                    ) : (
                      <>
                        <ChevronDown size={14} />
                        <span>
                          {t("emailing.syncCenter.toggleList.show", {
                            count: emails.length,
                          })}
                        </span>
                      </>
                    )}
                  </button>
                )}
              </div>

              {isOpen && emails.length > 0 && (
                <ul className={emailsListStyle}>
                  {emails.map((email) => (
                    <li key={email} className={emailItemStyle}>
                      {email}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>

      {/* Composable sync action controls */}
      <div className={optionsSectionStyle}>
        <h4 className={optionsTitleStyle}>
          {t("emailing.syncCenter.optionsTitle")}
        </h4>

        <label className={checkboxRowStyle}>
          <input
            type="checkbox"
            checked={options.addLocalContacts}
            onChange={(e) =>
              onChangeOptions({
                ...options,
                addLocalContacts: e.currentTarget.checked,
              })
            }
            disabled={isLoading}
          />
          <span>
            {t("emailing.syncCenter.options.addLocalContacts", {
              count: buckets.toAdd.length,
            })}
          </span>
        </label>

        <label className={checkboxRowStyle}>
          <input
            type="checkbox"
            checked={options.removeUnsubscribed}
            onChange={(e) =>
              onChangeOptions({
                ...options,
                removeUnsubscribed: e.currentTarget.checked,
              })
            }
            disabled={isLoading}
          />
          <span>
            {t("emailing.syncCenter.options.removeUnsubscribed", {
              count: buckets.unsubscribedToRemove.length,
            })}
          </span>
        </label>

        <div className={ovhOnlyGroupStyle} role="radiogroup">
          <span className={ovhOnlyLabelStyle}>
            {t("emailing.syncCenter.options.ovhOnlyLabel", {
              count: buckets.ovhOnly.length,
            })}
          </span>
          <div className={radioListStyle}>
            {OVH_ONLY_CHOICES.map((choice) => (
              <label key={choice.value} className={radioRowStyle}>
                <input
                  type="radio"
                  name="sync-ovh-only-action"
                  value={choice.value}
                  checked={options.ovhOnlyAction === choice.value}
                  onChange={() =>
                    onChangeOptions({
                      ...options,
                      ovhOnlyAction: choice.value,
                    })
                  }
                  disabled={isLoading}
                />
                <span>{t(choice.labelKey)}</span>
              </label>
            ))}
          </div>
        </div>
      </div>

      {plannedActionsCount === 0 && (
        <p className={noActionHintStyle}>
          {t("emailing.syncCenter.noActionSelected")}
        </p>
      )}

      <div className={footerStyle}>
        <Button
          color="success"
          onClick={onLaunch}
          disabled={isLoading || plannedActionsCount === 0}
          className={css({ flex: 1 })}
        >
          <div className={css({ display: "flex", alignItems: "center", gap: "0.5rem" })}>
            <ArrowRight size={18} />
            <span>
              {t("emailing.syncCenter.launchButton", {
                count: plannedActionsCount,
              })}
            </span>
          </div>
        </Button>
        <Button color="secondary" onClick={onCancel} disabled={isLoading}>
          {t("emailing.syncCenter.cancelButton")}
        </Button>
      </div>
    </div>
  );
};

const getToneBadgeStyle = (tone: BucketTone, count: number) => {
  if (count === 0) {
    return css({
      backgroundColor: "rgba(255, 255, 255, 0.06)",
      color: "rgba(255, 255, 255, 0.45)",
    });
  }
  switch (tone) {
    case "success":
      return css({
        backgroundColor: "rgba(16, 185, 129, 0.2)",
        color: "#6ee7b7",
      });
    case "danger":
      return css({
        backgroundColor: "rgba(239, 68, 68, 0.2)",
        color: "#fca5a5",
      });
    case "warning":
      return css({
        backgroundColor: "rgba(245, 158, 11, 0.2)",
        color: "#fcd34d",
      });
    case "neutral":
      return css({
        backgroundColor: "rgba(255, 255, 255, 0.12)",
        color: "rgba(255, 255, 255, 0.85)",
      });
  }
};

const syncPreviewBoxStyle = css({
  backgroundColor: "rgba(225, 29, 72, 0.05)",
  padding: "1.25rem",
  borderRadius: "16px",
  border: "1px dashed",
  borderColor: "amcoeurRose",
  marginTop: "1.25rem",
  display: "flex",
  flexDirection: "column",
  gap: "1rem",
});

const titleStyle = css({
  fontWeight: "bold",
  fontSize: "sm",
  color: "white",
});

const bucketsContainerStyle = css({
  display: "flex",
  flexDirection: "column",
  gap: "0.55rem",
});

const alreadySyncedRowStyle = css({
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  fontSize: "xs",
  color: "rgba(255, 255, 255, 0.65)",
  padding: "0.35rem 0.6rem",
});

const bucketCardStyle = css({
  borderRadius: "10px",
  backgroundColor: "rgba(0, 0, 0, 0.2)",
  border: "1px solid rgba(255, 255, 255, 0.06)",
  padding: "0.6rem 0.75rem",
  display: "flex",
  flexDirection: "column",
  gap: "0.5rem",
});

const bucketHeaderStyle = css({
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  gap: "0.75rem",
  flexWrap: "wrap",
});

const bucketLabelGroupStyle = css({
  display: "flex",
  alignItems: "center",
  gap: "0.55rem",
  minWidth: 0,
});

const bucketCountBadgeStyle = css({
  minWidth: "28px",
  textAlign: "center",
  padding: "0.1rem 0.45rem",
  borderRadius: "9999px",
  fontSize: "xs",
  fontWeight: "700",
  flexShrink: 0,
});

const bucketLabelStyle = css({
  fontSize: "xs",
  color: "rgba(255, 255, 255, 0.85)",
});

const toggleButtonStyle = css({
  display: "inline-flex",
  alignItems: "center",
  gap: "0.3rem",
  background: "transparent",
  border: "none",
  color: "amcoeurPale",
  fontSize: "xs",
  cursor: "pointer",
  padding: "2px 6px",
  borderRadius: "6px",
  "&:hover": {
    color: "white",
    backgroundColor: "rgba(255, 255, 255, 0.06)",
  },
});

const emailsListStyle = css({
  listStyle: "none",
  margin: 0,
  padding: "0.5rem 0.65rem",
  maxHeight: "140px",
  overflowY: "auto",
  borderRadius: "8px",
  backgroundColor: "rgba(0, 0, 0, 0.3)",
  border: "1px solid rgba(255, 255, 255, 0.06)",
  display: "flex",
  flexDirection: "column",
  gap: "0.25rem",
});

const emailItemStyle = css({
  fontFamily: "mono",
  fontSize: "xs",
  color: "rgba(255, 255, 255, 0.8)",
  wordBreak: "break-all",
});

const optionsSectionStyle = css({
  display: "flex",
  flexDirection: "column",
  gap: "0.65rem",
  paddingTop: "0.75rem",
  borderTop: "1px solid rgba(255, 255, 255, 0.08)",
});

const optionsTitleStyle = css({
  fontSize: "xs",
  fontWeight: "bold",
  textTransform: "uppercase",
  letterSpacing: "wider",
  color: "amcoeurPale",
});

const checkboxRowStyle = css({
  display: "flex",
  alignItems: "flex-start",
  gap: "0.55rem",
  fontSize: "xs",
  color: "white",
  cursor: "pointer",
  "& input": {
    marginTop: "2px",
    accentColor: "#e11d48",
    cursor: "pointer",
  },
});

const ovhOnlyGroupStyle = css({
  display: "flex",
  flexDirection: "column",
  gap: "0.4rem",
  padding: "0.65rem 0.75rem",
  borderRadius: "10px",
  backgroundColor: "rgba(255, 255, 255, 0.03)",
  border: "1px solid rgba(255, 255, 255, 0.06)",
});

const ovhOnlyLabelStyle = css({
  fontSize: "xs",
  fontWeight: "600",
  color: "#fcd34d",
});

const radioListStyle = css({
  display: "flex",
  flexDirection: "column",
  gap: "0.35rem",
});

const radioRowStyle = css({
  display: "flex",
  alignItems: "center",
  gap: "0.5rem",
  fontSize: "xs",
  color: "rgba(255, 255, 255, 0.85)",
  cursor: "pointer",
  "& input": {
    accentColor: "#e11d48",
    cursor: "pointer",
  },
});

const noActionHintStyle = css({
  fontSize: "xs",
  color: "rgba(255, 255, 255, 0.5)",
  fontStyle: "italic",
});

const footerStyle = css({
  display: "flex",
  gap: "0.75rem",
  marginTop: "0.25rem",
});
