import { AlertTriangle, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";

import { css, cx } from "../../../styled-system/css";
import { SyncFailedAction, SyncJobStatus } from "../types";

type SyncProgressProps = {
  jobStatus: SyncJobStatus | null;
  onClose: () => void;
};

export const SyncProgress = ({ jobStatus, onClose }: SyncProgressProps) => {
  const { t } = useTranslation();
  const failedItems = jobStatus?.failedItems ?? [];

  const statusLabel =
    jobStatus?.status === "processing"
      ? t("emailing.syncCenter.progress.processing")
      : jobStatus?.status === "completed"
        ? t("emailing.syncCenter.progress.completed")
        : jobStatus?.status === "failed"
          ? t("emailing.syncCenter.progress.failed")
          : t("emailing.syncCenter.progress.pending");

  const progressPercent = jobStatus?.total
    ? Math.min(100, (jobStatus.processed / jobStatus.total) * 100)
    : jobStatus?.status === "completed"
      ? 100
      : 0;

  return (
    <div className={containerStyle}>
      <div className={headerStyle}>
        <span
          className={css({
            fontSize: "sm",
            fontWeight: "bold",
            color:
              jobStatus?.status === "completed"
                ? "green.400"
                : jobStatus?.status === "failed"
                  ? "red.400"
                  : "amcoeurPale",
          })}
        >
          {statusLabel}
        </span>

        {(jobStatus?.status === "completed" ||
          jobStatus?.status === "failed") && (
          <button
            type="button"
            onClick={onClose}
            className={clearButtonStyle}
            title={t("emailing.syncCenter.progress.clearTitle")}
            aria-label={t("emailing.syncCenter.progress.clearTitle")}
          >
            <Trash2 size={16} />
          </button>
        )}
      </div>

      <div className={counterMetaStyle}>
        {jobStatus?.processed ?? 0} / {jobStatus?.total ?? 0}
      </div>

      {/* Progress Bar */}
      <div className={progressTrackStyle}>
        <div
          className={css({
            height: "100%",
            backgroundColor:
              jobStatus?.status === "failed"
                ? "red.500"
                : jobStatus?.status === "completed"
                  ? "green.400"
                  : "amcoeurRose",
            transition: "width 0.3s ease",
          })}
          style={{ width: `${progressPercent}%` }}
        />
      </div>

      {/* Breakdown by action type */}
      <div className={statsGridStyle}>
        <div className={statItemStyle}>
          <span className={statLabelStyle}>
            {t("emailing.syncCenter.progress.added")}
          </span>
          <span className={css({ fontSize: "md", fontWeight: "bold", color: "green.400" })}>
            {jobStatus?.added ?? 0}
          </span>
        </div>

        <div className={statItemStyle}>
          <span className={statLabelStyle}>
            {t("emailing.syncCenter.progress.removed")}
          </span>
          <span className={css({ fontSize: "md", fontWeight: "bold", color: "orange.400" })}>
            {jobStatus?.removed ?? 0}
          </span>
        </div>

        <div className={statItemStyle}>
          <span className={statLabelStyle}>
            {t("emailing.syncCenter.progress.repatriated")}
          </span>
          <span className={css({ fontSize: "md", fontWeight: "bold", color: "#60a5fa" })}>
            {jobStatus?.repatriated ?? 0}
          </span>
        </div>

        <div className={statItemStyle}>
          <span className={statLabelStyle}>
            {t("emailing.syncCenter.progress.errors")}
          </span>
          <span
            className={css({
              fontSize: "md",
              fontWeight: "bold",
              color: (jobStatus?.errors ?? 0) > 0 ? "red.400" : "white",
            })}
          >
            {jobStatus?.errors ?? 0}
          </span>
        </div>
      </div>

      {jobStatus?.status === "failed" && jobStatus.error && (
        <p className={fatalErrorStyle}>
          {t("emailing.syncCenter.progress.fatalError", {
            message: jobStatus.error,
          })}
        </p>
      )}

      {failedItems.length > 0 && (
        <div className={failedReportBoxStyle}>
          <div className={failedReportHeaderStyle}>
            <AlertTriangle size={15} />
            <strong>
              {t("emailing.syncCenter.progress.failedReportTitle", {
                count: failedItems.length,
              })}
            </strong>
          </div>
          <ul className={failedListStyle}>
            {failedItems.map((item, idx) => (
              <li key={`${item.email}-${item.action}-${idx}`} className={failedItemRowStyle}>
                <div className={failedItemTopStyle}>
                  <span className={failedEmailStyle}>{item.email}</span>
                  <span
                    className={cx(
                      actionTagStyle,
                      getActionTagTone(item.action),
                    )}
                  >
                    {t(`emailing.syncCenter.progress.actions.${item.action}`)}
                  </span>
                </div>
                <span className={failedReasonStyle}>{item.reason}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

const getActionTagTone = (action: SyncFailedAction) => {
  switch (action) {
    case "add":
      return css({
        backgroundColor: "rgba(16, 185, 129, 0.16)",
        color: "#6ee7b7",
      });
    case "remove":
      return css({
        backgroundColor: "rgba(239, 68, 68, 0.16)",
        color: "#fca5a5",
      });
    case "repatriate":
      return css({
        backgroundColor: "rgba(59, 130, 246, 0.16)",
        color: "#93c5fd",
      });
  }
};

const containerStyle = css({
  backgroundColor: "rgba(255, 255, 255, 0.03)",
  padding: "1.25rem",
  borderRadius: "16px",
  display: "flex",
  flexDirection: "column",
  gap: "1rem",
  marginTop: "1rem",
});

const headerStyle = css({
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
});

const clearButtonStyle = css({
  background: "transparent",
  border: "none",
  color: "rgba(255, 255, 255, 0.3)",
  cursor: "pointer",
  transition: "color 0.2s",
  "&:hover": {
    color: "#ef4444",
  },
});

const counterMetaStyle = css({
  fontSize: "xs",
  color: "rgba(255, 255, 255, 0.45)",
  textAlign: "right",
  marginTop: "-0.4rem",
});

const progressTrackStyle = css({
  width: "100%",
  height: "6px",
  backgroundColor: "rgba(255, 255, 255, 0.1)",
  borderRadius: "full",
  overflow: "hidden",
});

const statsGridStyle = css({
  display: "grid",
  gridTemplateColumns: "repeat(4, 1fr)",
  gap: "0.75rem",
});

const statItemStyle = css({
  display: "flex",
  flexDirection: "column",
  gap: "0.15rem",
});

const statLabelStyle = css({
  fontSize: "xs",
  color: "rgba(255, 255, 255, 0.4)",
});

const fatalErrorStyle = css({
  color: "red.400",
  fontSize: "xs",
  borderTop: "1px solid rgba(239, 68, 68, 0.2)",
  paddingTop: "0.5rem",
});

const failedReportBoxStyle = css({
  display: "flex",
  flexDirection: "column",
  gap: "0.6rem",
  padding: "0.85rem",
  borderRadius: "12px",
  backgroundColor: "rgba(239, 68, 68, 0.08)",
  border: "1px solid rgba(239, 68, 68, 0.3)",
});

const failedReportHeaderStyle = css({
  display: "flex",
  alignItems: "center",
  gap: "0.45rem",
  color: "#fca5a5",
  fontSize: "xs",
});

const failedListStyle = css({
  listStyle: "none",
  margin: 0,
  padding: 0,
  maxHeight: "160px",
  overflowY: "auto",
  display: "flex",
  flexDirection: "column",
  gap: "0.45rem",
});

const failedItemRowStyle = css({
  display: "flex",
  flexDirection: "column",
  gap: "0.2rem",
  padding: "0.45rem 0.6rem",
  borderRadius: "8px",
  backgroundColor: "rgba(0, 0, 0, 0.25)",
});

const failedItemTopStyle = css({
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: "0.5rem",
  flexWrap: "wrap",
});

const failedEmailStyle = css({
  fontFamily: "mono",
  fontSize: "xs",
  color: "white",
  wordBreak: "break-all",
});

const actionTagStyle = css({
  padding: "0.1rem 0.45rem",
  borderRadius: "9999px",
  fontSize: "10px",
  fontWeight: "700",
  textTransform: "uppercase",
});

const failedReasonStyle = css({
  fontSize: "xs",
  color: "rgba(255, 255, 255, 0.65)",
});
