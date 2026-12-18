import {
  ArrowRight,
  GitCompareArrows,
  Mail,
  ShieldAlert,
  ShieldCheck,
  Users2,
  UserX,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";

import { css, cx } from "../../../styled-system/css";
import { OvhHealthAudit } from "../types";

type StatsGridProps = {
  stats: {
    ovh: { count: number; name: string };
    db: { contactsCount: number; unsubscribesCount: number };
    audit?: OvhHealthAudit;
  };
  isLoading: boolean;
};

/**
 * Clickable health KPI cards summarizing OVH subscribers, RGPD anomalies, sync drift,
 * local contacts, and the unsubscribe blacklist.
 */
export const StatsGrid = ({ stats, isLoading }: StatsGridProps) => {
  const { t } = useTranslation();

  const audit = stats.audit;
  const unsubscribedInOvhCount = audit?.unsubscribedInOvh.length ?? 0;
  const pendingToOvhCount = audit?.pendingToOvhCount ?? 0;
  const ovhOnlyCount = audit?.ovhOnlyCount ?? 0;
  const syncedCount = audit?.syncedCount ?? 0;
  const totalDrift = pendingToOvhCount + ovhOnlyCount;
  const hasRgpdIssue = unsubscribedInOvhCount > 0;
  const hasDrift = totalDrift > 0;

  return (
    <div className={statsGridStyle}>
      {/* 1. OVH Subscribers */}
      <Link to="/emailing/ovh" className={statCardStyle}>
        <div className={cardTopRowStyle}>
          <span className={statLabelStyle}>
            {t("emailing.stats.ovhSubscribers", {
              name: stats.ovh.name || "amcoeur",
            })}
          </span>
          <Mail size={16} className={iconNeutralStyle} />
        </div>
        <div className={statValueStyle}>
          {isLoading ? "..." : stats.ovh.count}
        </div>
        <div className={cardFooterRowStyle}>
          <span className={statSubtextStyle}>
            {isLoading
              ? ""
              : t("emailing.stats.syncedSubtitle", { count: syncedCount })}
          </span>
          <ArrowRight size={14} className={arrowIconStyle} />
        </div>
      </Link>

      {/* 2. Unsubscribed currently on OVH (RGPD health) */}
      <Link
        to="/emailing/ovh?filter=unsubscribed"
        className={cx(
          statCardStyle,
          !isLoading && (hasRgpdIssue ? alertCardStyle : healthyCardStyle),
        )}
      >
        <div className={cardTopRowStyle}>
          <span className={statLabelStyle}>
            {t("emailing.stats.unsubscribedInOvh")}
          </span>
          {hasRgpdIssue ? (
            <ShieldAlert size={16} color="#f87171" />
          ) : (
            <ShieldCheck size={16} color="#34d399" />
          )}
        </div>
        <div
          className={cx(
            statValueStyle,
            !isLoading &&
              (hasRgpdIssue
                ? css({ color: "#f87171!" })
                : css({ color: "#34d399!" })),
          )}
        >
          {isLoading ? "..." : unsubscribedInOvhCount}
        </div>
        <div className={cardFooterRowStyle}>
          <span
            className={cx(
              statusPillStyle,
              hasRgpdIssue ? dangerPillStyle : successPillStyle,
            )}
          >
            {hasRgpdIssue
              ? t("emailing.stats.rgpdActionRequired")
              : t("emailing.stats.rgpdOk")}
          </span>
          <ArrowRight size={14} className={arrowIconStyle} />
        </div>
      </Link>

      {/* 3. Sync Drift */}
      <Link
        to="/emailing/ovh?filter=ovh_only"
        className={cx(statCardStyle, !isLoading && hasDrift && warningCardStyle)}
      >
        <div className={cardTopRowStyle}>
          <span className={statLabelStyle}>{t("emailing.stats.syncDrift")}</span>
          <GitCompareArrows
            size={16}
            color={hasDrift ? "#fb923c" : "rgba(255,255,255,0.45)"}
          />
        </div>
        <div className={statValueStyle}>{isLoading ? "..." : totalDrift}</div>
        <div className={cardFooterRowStyle}>
          <span className={statSubtextStyle}>
            {isLoading
              ? ""
              : hasDrift
                ? t("emailing.stats.syncDriftDetail", {
                    pending: pendingToOvhCount,
                    ovhOnly: ovhOnlyCount,
                  })
                : t("emailing.stats.syncAligned")}
          </span>
          <ArrowRight size={14} className={arrowIconStyle} />
        </div>
      </Link>

      {/* 4. Local Contacts */}
      <Link to="/emailing/contacts" className={statCardStyle}>
        <div className={cardTopRowStyle}>
          <span className={statLabelStyle}>
            {t("emailing.stats.localContacts")}
          </span>
          <Users2 size={16} className={iconNeutralStyle} />
        </div>
        <div className={statValueStyle}>
          {isLoading ? "..." : stats.db.contactsCount}
        </div>
        <div className={cardFooterRowStyle}>
          <span className={statSubtextStyle}>
            {t("emailing.stats.localContactsSubtitle")}
          </span>
          <ArrowRight size={14} className={arrowIconStyle} />
        </div>
      </Link>

      {/* 5. Unsubscribes Blacklist */}
      <Link to="/emailing/desinscrits" className={statCardStyle}>
        <div className={cardTopRowStyle}>
          <span className={statLabelStyle}>{t("emailing.stats.blacklist")}</span>
          <UserX size={16} className={iconNeutralStyle} />
        </div>
        <div className={statValueStyle}>
          {isLoading ? "..." : stats.db.unsubscribesCount}
        </div>
        <div className={cardFooterRowStyle}>
          <span className={statSubtextStyle}>
            {t("emailing.stats.blacklistSubtitle")}
          </span>
          <ArrowRight size={14} className={arrowIconStyle} />
        </div>
      </Link>
    </div>
  );
};

const statsGridStyle = css({
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
  gap: "1.25rem",
});

const statCardStyle = css({
  backgroundColor: "rgba(255, 255, 255, 0.03)",
  border: "1px solid rgba(255, 255, 255, 0.07)",
  padding: "1.25rem 1.4rem",
  borderRadius: "16px",
  textAlign: "left",
  textDecoration: "none",
  display: "flex",
  flexDirection: "column",
  gap: "0.5rem",
  transition: "all 0.2s ease",
  "&:hover": {
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    borderColor: "rgba(225, 29, 72, 0.35)",
    transform: "translateY(-2px)",
  },
});

const alertCardStyle = css({
  backgroundColor: "rgba(239, 68, 68, 0.08)",
  borderColor: "rgba(239, 68, 68, 0.45)",
  "&:hover": {
    backgroundColor: "rgba(239, 68, 68, 0.13)",
    borderColor: "#ef4444",
  },
});

const healthyCardStyle = css({
  borderColor: "rgba(16, 185, 129, 0.25)",
});

const warningCardStyle = css({
  borderColor: "rgba(251, 146, 60, 0.3)",
});

const cardTopRowStyle = css({
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  gap: "0.5rem",
});

const statLabelStyle = css({
  color: "amcoeurPale",
  fontSize: "xs",
  textTransform: "uppercase",
  letterSpacing: "wider",
  fontWeight: "600",
});

const iconNeutralStyle = css({
  color: "rgba(255, 255, 255, 0.45)",
  flexShrink: 0,
});

const statValueStyle = css({
  fontSize: "2xl",
  fontWeight: "bold",
  color: "white",
  lineHeight: "tight",
});

const cardFooterRowStyle = css({
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  gap: "0.5rem",
  marginTop: "auto",
  paddingTop: "0.25rem",
});

const statSubtextStyle = css({
  fontSize: "xs",
  color: "rgba(255, 255, 255, 0.45)",
});

const arrowIconStyle = css({
  color: "rgba(255, 255, 255, 0.3)",
  flexShrink: 0,
});

const statusPillStyle = css({
  fontSize: "11px",
  fontWeight: "700",
  padding: "0.15rem 0.55rem",
  borderRadius: "full",
});

const dangerPillStyle = css({
  backgroundColor: "rgba(239, 68, 68, 0.2)",
  color: "#fca5a5",
});

const successPillStyle = css({
  backgroundColor: "rgba(16, 185, 129, 0.15)",
  color: "#6ee7b7",
});
