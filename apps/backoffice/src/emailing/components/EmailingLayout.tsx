import { UserRole } from "@amcoeur/types";
import {
  Clock,
  Edit3,
  History,
  LayoutDashboard,
  Mail,
  RefreshCw,
  Users2,
  UserX,
} from "lucide-react";
import { ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { NavLink, Outlet } from "react-router";

import { css, cx } from "../../../styled-system/css";
import Button from "../../global/components/atoms/Button/Button";
import { useCurrentUser } from "../../global/hooks/useUser";
import { checkUserPermissions } from "../../global/utils/user";
import {
  useGetMailingListStats,
  useRefreshMailingList,
} from "../hooks/useContacts";
import { formatOvhFreshness } from "../utils/formatRelativeTime";

type EmailingTab = {
  id: string;
  to: string;
  label: string;
  icon: ReactNode;
  end?: boolean;
  badge?: number;
  badgeTone?: "default" | "alert";
  visible: boolean;
};

const OVH_DEFAULT_DOMAIN = "amcoeur.org";

export function EmailingLayout() {
  const { t } = useTranslation();
  const { currentUser } = useCurrentUser();
  const [nowMs, setNowMs] = useState(() => Date.now());

  const hasEmailingAccess = currentUser
    ? checkUserPermissions(currentUser, [
        UserRole.ADMIN,
        UserRole.EMAILING_MANAGER,
      ])
    : false;
  const hasContactsAccess = currentUser
    ? hasEmailingAccess ||
      checkUserPermissions(currentUser, [UserRole.CONTACT_MANAGER])
    : false;

  const { data: statsData, isPending: isPendingStats } =
    useGetMailingListStats(hasEmailingAccess);
  const refreshMutation = useRefreshMailingList();

  // Met à jour l'indicateur de fraîcheur relatif chaque minute
  useEffect(() => {
    if (!hasEmailingAccess) return;
    const intervalId = window.setInterval(() => {
      setNowMs(Date.now());
    }, 60_000);
    return () => window.clearInterval(intervalId);
  }, [hasEmailingAccess]);

  const mailingListEmail = statsData?.ovh.name
    ? `${statsData.ovh.name}@${OVH_DEFAULT_DOMAIN}`
    : `amcoeur@${OVH_DEFAULT_DOMAIN}`;

  const freshnessLabel = isPendingStats
    ? t("emailing.header.freshness.loading")
    : formatOvhFreshness(statsData?.ovh.fetchedAt, t, nowMs);

  const hasRgpdAlert = (statsData?.audit?.unsubscribedInOvh.length ?? 0) > 0;

  const tabs: EmailingTab[] = [
    {
      id: "overview",
      to: "/emailing",
      label: t("emailing.tabs.overview"),
      icon: <LayoutDashboard size={17} />,
      end: true,
      visible: hasEmailingAccess,
    },
    {
      id: "ovh",
      to: "/emailing/ovh",
      label: t("emailing.tabs.ovhList"),
      icon: <Mail size={17} />,
      badge: hasEmailingAccess && statsData ? statsData.ovh.count : undefined,
      badgeTone: hasRgpdAlert ? "alert" : "default",
      visible: hasEmailingAccess,
    },
    {
      id: "contacts",
      to: "/emailing/contacts",
      label: t("emailing.tabs.contacts"),
      icon: <Users2 size={17} />,
      badge:
        hasEmailingAccess && statsData
          ? statsData.db.contactsCount
          : undefined,
      visible: hasContactsAccess,
    },
    {
      id: "unsubscribes",
      to: "/emailing/desinscrits",
      label: t("emailing.tabs.unsubscribes"),
      icon: <UserX size={17} />,
      badge:
        hasEmailingAccess && statsData
          ? statsData.db.unsubscribesCount
          : undefined,
      badgeTone: hasRgpdAlert ? "alert" : "default",
      visible: hasEmailingAccess,
    },
    {
      id: "campaigns",
      to: "/emailing/campagnes",
      label: t("emailing.tabs.campaigns"),
      icon: <History size={17} />,
      visible: hasEmailingAccess,
    },
  ];

  const visibleTabs = tabs.filter((tab) => tab.visible);

  return (
    <div className={layoutContainerStyle}>
      <header className={headerWrapperStyle}>
        <div className={headerTopRowStyle}>
          <div className={titleBlockStyle}>
            <div className={titleLineStyle}>
              <h1 className={titleStyle}>
                {hasEmailingAccess
                  ? t("emailing.header.title")
                  : t("emailing.header.contactsTitle")}
              </h1>
              {hasEmailingAccess && (
                <span className={listPillStyle} title={mailingListEmail}>
                  <Mail size={13} />
                  {mailingListEmail}
                </span>
              )}
            </div>
            <p className={subtitleStyle}>
              {hasEmailingAccess
                ? t("emailing.header.subtitle")
                : t("emailing.header.contactsSubtitle")}
            </p>
            {hasEmailingAccess && (
              <div className={freshnessRowStyle}>
                <Clock size={13} />
                <span>{freshnessLabel}</span>
              </div>
            )}
          </div>

          {hasEmailingAccess && (
            <div className={headerActionsStyle}>
              <Button
                color="secondary"
                onClick={() => refreshMutation.mutate()}
                disabled={refreshMutation.isPending}
              >
                <RefreshCw
                  size={16}
                  className={cx(
                    css({ marginRight: "0.5rem" }),
                    refreshMutation.isPending &&
                      css({ animation: "spin 1s linear infinite" }),
                  )}
                />
                {refreshMutation.isPending
                  ? t("emailing.header.refreshing")
                  : t("emailing.header.refresh")}
              </Button>

              <Button color="primary" to="/emailing/composer">
                <Edit3 size={16} className={css({ marginRight: "0.5rem" })} />
                {t("emailing.header.compose")}
              </Button>
            </div>
          )}
        </div>

        {refreshMutation.isError && !refreshMutation.isPending && (
          <div role="alert" className={refreshErrorStyle}>
            {t("emailing.header.refreshError")}
          </div>
        )}

        {visibleTabs.length > 0 && (
          <nav
            aria-label={t("emailing.tabs.ariaLabel")}
            className={tabsBarStyle}
          >
            {visibleTabs.map((tab) => (
              <NavLink
                key={tab.id}
                to={tab.to}
                end={tab.end}
                className={({ isActive }) =>
                  cx(tabLinkStyle, isActive && activeTabLinkStyle)
                }
              >
                {({ isActive }) => (
                  <>
                    <span className={tabIconStyle}>{tab.icon}</span>
                    <span>{tab.label}</span>
                    {tab.badge !== undefined && (
                      <span
                        className={cx(
                          tabBadgeStyle,
                          isActive && activeTabBadgeStyle,
                          tab.badgeTone === "alert" && alertTabBadgeStyle,
                        )}
                      >
                        {tab.badge}
                      </span>
                    )}
                  </>
                )}
              </NavLink>
            ))}
          </nav>
        )}
      </header>

      <div className={outletWrapperStyle}>
        <Outlet />
      </div>
    </div>
  );
}

const layoutContainerStyle = css({
  display: "flex",
  flexDirection: "column",
  gap: "2rem",
});

const headerWrapperStyle = css({
  display: "flex",
  flexDirection: "column",
  gap: "1.25rem",
  borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
});

const headerTopRowStyle = css({
  display: "flex",
  flexDirection: "column",
  justifyContent: "space-between",
  alignItems: "flex-start",
  gap: "1.25rem",
  lg: {
    flexDirection: "row",
    alignItems: "center",
  },
});

const titleBlockStyle = css({
  display: "flex",
  flexDirection: "column",
  gap: "0.4rem",
});

const titleLineStyle = css({
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  gap: "0.75rem",
});

const titleStyle = css({
  fontSize: "2xl",
  fontWeight: "bold",
  color: "white",
  lineHeight: "tight",
});

const listPillStyle = css({
  display: "inline-flex",
  alignItems: "center",
  gap: "0.4rem",
  padding: "0.25rem 0.7rem",
  borderRadius: "full",
  backgroundColor: "rgba(225, 29, 72, 0.12)",
  border: "1px solid rgba(225, 29, 72, 0.3)",
  color: "amcoeurPale",
  fontSize: "xs",
  fontWeight: "600",
});

const subtitleStyle = css({
  fontSize: "sm",
  color: "rgba(255, 255, 255, 0.55)",
});

const freshnessRowStyle = css({
  display: "inline-flex",
  alignItems: "center",
  gap: "0.4rem",
  fontSize: "xs",
  color: "rgba(255, 255, 255, 0.45)",
  marginTop: "0.15rem",
});

const headerActionsStyle = css({
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  gap: "0.75rem",
  flexShrink: 0,
});

const refreshErrorStyle = css({
  fontSize: "xs",
  color: "#f87171",
  backgroundColor: "rgba(239, 68, 68, 0.08)",
  border: "1px solid rgba(239, 68, 68, 0.25)",
  borderRadius: "10px",
  padding: "0.6rem 0.9rem",
});

const tabsBarStyle = css({
  display: "flex",
  alignItems: "center",
  gap: "0.25rem",
  overflowX: "auto",
  marginBottom: "-1px",
});

const tabLinkStyle = css({
  display: "inline-flex",
  alignItems: "center",
  gap: "0.5rem",
  padding: "0.75rem 1rem",
  fontSize: "sm",
  fontWeight: "600",
  color: "rgba(255, 255, 255, 0.55)",
  textDecoration: "none",
  whiteSpace: "nowrap",
  borderBottom: "2px solid transparent",
  borderTopLeftRadius: "10px",
  borderTopRightRadius: "10px",
  transition: "all 0.2s ease",
  "&:hover": {
    color: "white",
    backgroundColor: "rgba(255, 255, 255, 0.04)",
  },
});

const activeTabLinkStyle = css({
  color: "white!",
  borderBottomColor: "amcoeurRose!",
  backgroundColor: "rgba(225, 29, 72, 0.08)",
});

const tabIconStyle = css({
  display: "inline-flex",
  alignItems: "center",
});

const tabBadgeStyle = css({
  fontSize: "xs",
  fontWeight: "700",
  padding: "0.1rem 0.5rem",
  borderRadius: "full",
  backgroundColor: "rgba(255, 255, 255, 0.08)",
  color: "rgba(255, 255, 255, 0.75)",
});

const activeTabBadgeStyle = css({
  backgroundColor: "rgba(225, 29, 72, 0.25)",
  color: "amcoeurPale",
});

const alertTabBadgeStyle = css({
  backgroundColor: "rgba(239, 68, 68, 0.2)",
  color: "#f87171",
});

const outletWrapperStyle = css({
  display: "flex",
  flexDirection: "column",
  gap: "2rem",
});

export default EmailingLayout;
