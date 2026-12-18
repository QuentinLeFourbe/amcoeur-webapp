import {
  AlertTriangle,
  FileDown,
  Mail,
  Plus,
  RefreshCw,
  Search,
  UserPlus,
  UserX,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import { useDebounceValue } from "usehooks-ts";

import { css, cx } from "../../../styled-system/css";
import Button from "../../global/components/atoms/Button/Button";
import Card from "../../global/components/atoms/Card/Card";
import Input from "../../global/components/atoms/Input/Input";
import Spinner from "../../global/components/atoms/Spinner/Spinner";
import Table, { TableSkeletonRows } from "../../global/components/atoms/Table/Table";
import Pagination from "../../global/components/molecules/Pagination/Pagination";
import { exportOVHList } from "../api/contact";
import { AddOvhSubscriberModal } from "../components/AddOvhSubscriberModal";
import { RemoveOvhSubscribersModal } from "../components/RemoveOvhSubscribersModal";
import {
  useBulkRemoveOvhSubscribers,
  useGetMailingListStats,
  useGetOvhSubscribers,
  useRemoveSubscriber,
  useRepatriateOvhSubscribers,
} from "../hooks/useContacts";
import {
  AddOvhSubscriberResponse,
  OvhSubscriberFilter,
  OvhSubscriberItem,
  OvhSubscriberStatus,
} from "../types";

const PAGE_LIMIT = 25;

type FeedbackBannerState = {
  tone: "success" | "warning" | "error";
  message: string;
  detail?: string;
} | null;

type RemoveTargetState = {
  mode: "single" | "bulk";
  emails: string[];
} | null;

const normalizeFilterParam = (raw: string | null): OvhSubscriberFilter => {
  if (raw === "unsubscribed" || raw === "unsubscribed_on_ovh") {
    return "unsubscribed_on_ovh";
  }
  if (raw === "ovh_only") {
    return "ovh_only";
  }
  if (raw === "synced") {
    return "synced";
  }
  return "all";
};

const FILTER_OPTIONS: OvhSubscriberFilter[] = [
  "all",
  "unsubscribed_on_ovh",
  "ovh_only",
  "synced",
];

function OvhSubscribersPage() {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();

  const filter = normalizeFilterParam(searchParams.get("filter"));
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [debouncedSearch] = useDebounceValue(search, 300);

  // Selected rows keyed by email so we retain status metadata for bulk actions
  const [selectedByEmail, setSelectedByEmail] = useState<
    Record<string, OvhSubscriberStatus>
  >({});
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<RemoveTargetState>(null);
  const [feedback, setFeedback] = useState<FeedbackBannerState>(null);

  const { data: statsData } = useGetMailingListStats();
  const {
    data: subscribersData,
    isPending,
    isFetching,
    isError,
    refetch,
  } = useGetOvhSubscribers(page, PAGE_LIMIT, debouncedSearch, filter);

  const removeSingleMutation = useRemoveSubscriber();
  const bulkRemoveMutation = useBulkRemoveOvhSubscribers();
  const repatriateMutation = useRepatriateOvhSubscribers();

  useEffect(() => {
    setPage(1);
    setSelectedByEmail({});
  }, [debouncedSearch, filter]);

  const mailingListEmail = statsData?.ovh.name
    ? `${statsData.ovh.name}@amcoeur.org`
    : "amcoeur@amcoeur.org";

  const items = subscribersData?.data ?? [];
  const counts = subscribersData?.counts ?? {
    all: statsData?.ovh.count ?? 0,
    synced: 0,
    unsubscribed_on_ovh: 0,
    ovh_only: 0,
  };
  const pagination = subscribersData?.pagination ?? {
    total: 0,
    page: 1,
    limit: PAGE_LIMIT,
    pages: 1,
  };

  const selectedEmails = useMemo(
    () => Object.keys(selectedByEmail),
    [selectedByEmail],
  );
  const selectedOvhOnlyEmails = useMemo(
    () =>
      selectedEmails.filter((email) => selectedByEmail[email] === "ovh_only"),
    [selectedByEmail, selectedEmails],
  );

  const isAllOnPageSelected =
    items.length > 0 && items.every((item) => Boolean(selectedByEmail[item.email]));

  const handleSelectFilter = (nextFilter: OvhSubscriberFilter) => {
    setPage(1);
    const nextParams = new URLSearchParams(searchParams);
    if (nextFilter === "all") {
      nextParams.delete("filter");
    } else {
      nextParams.set("filter", nextFilter);
    }
    setSearchParams(nextParams, { replace: true });
  };

  const handleToggleSelectAllOnPage = () => {
    setSelectedByEmail((prev) => {
      const next = { ...prev };
      if (isAllOnPageSelected) {
        for (const item of items) {
          delete next[item.email];
        }
      } else {
        for (const item of items) {
          next[item.email] = item.status;
        }
      }
      return next;
    });
  };

  const handleToggleRow = (item: OvhSubscriberItem) => {
    setSelectedByEmail((prev) => {
      const next = { ...prev };
      if (next[item.email]) {
        delete next[item.email];
      } else {
        next[item.email] = item.status;
      }
      return next;
    });
  };

  const handleAddedSubscriber = (response: AddOvhSubscriberResponse) => {
    setFeedback({
      tone: response.alreadyPresent ? "warning" : "success",
      message: response.alreadyPresent
        ? t("emailing.ovhPage.feedback.alreadyPresent", {
            email: response.email,
          })
        : t("emailing.ovhPage.feedback.added", { email: response.email }),
    });
  };

  const handleConfirmRemove = () => {
    if (!removeTarget || removeTarget.emails.length === 0) {
      return;
    }

    if (removeTarget.mode === "single") {
      const targetEmail = removeTarget.emails[0];
      removeSingleMutation.mutate(
        { email: targetEmail, addToUnsubscribes: true },
        {
          onSuccess: () => {
            setRemoveTarget(null);
            setSelectedByEmail((prev) => {
              const next = { ...prev };
              delete next[targetEmail];
              return next;
            });
            setFeedback({
              tone: "success",
              message: t("emailing.ovhPage.feedback.removedAndBlacklisted", {
                count: 1,
              }),
            });
          },
          onError: () => {
            setRemoveTarget(null);
            setFeedback({
              tone: "error",
              message: t("emailing.ovhPage.feedback.genericError"),
            });
          },
        },
      );
      return;
    }

    bulkRemoveMutation.mutate(
      { emails: removeTarget.emails, addToUnsubscribes: true },
      {
        onSuccess: (result) => {
          setRemoveTarget(null);
          setSelectedByEmail({});
          setFeedback({
            tone: result.failed.length > 0 ? "warning" : "success",
            message: t("emailing.ovhPage.feedback.removedAndBlacklisted", {
              count: result.removedCount,
            }),
            detail:
              result.failed.length > 0
                ? t("emailing.ovhPage.feedback.removePartialFailed", {
                    failed: result.failed.length,
                  })
                : undefined,
          });
        },
        onError: () => {
          setRemoveTarget(null);
          setFeedback({
            tone: "error",
            message: t("emailing.ovhPage.feedback.genericError"),
          });
        },
      },
    );
  };

  const handleRepatriate = (emailsToRepatriate: string[]) => {
    if (emailsToRepatriate.length === 0) {
      return;
    }

    repatriateMutation.mutate(
      { emails: emailsToRepatriate },
      {
        onSuccess: (result) => {
          setSelectedByEmail((prev) => {
            const next = { ...prev };
            for (const email of emailsToRepatriate) {
              delete next[email];
            }
            return next;
          });
          const hasSkipped =
            result.skippedExistingCount > 0 ||
            result.skippedUnsubscribedCount > 0;
          setFeedback({
            tone: result.importedCount > 0 ? "success" : "warning",
            message: t("emailing.ovhPage.feedback.repatriated", {
              imported: result.importedCount,
            }),
            detail: hasSkipped
              ? t("emailing.ovhPage.feedback.repatriateSkipped", {
                  existing: result.skippedExistingCount,
                  unsubscribed: result.skippedUnsubscribedCount,
                })
              : undefined,
          });
        },
        onError: () => {
          setFeedback({
            tone: "error",
            message: t("emailing.ovhPage.feedback.genericError"),
          });
        },
      },
    );
  };

  const isFilteredView =
    filter !== "all" || debouncedSearch.trim().length > 0;

  const isRemovePending =
    removeSingleMutation.isPending || bulkRemoveMutation.isPending;

  return (
    <Card
      title={t("emailing.ovhPage.title")}
      description={
        isPending
          ? t("emailing.header.freshness.loading")
          : t("emailing.ovhPage.description", {
              count: counts.all,
              list: mailingListEmail,
            })
      }
      icon={<Mail size={24} color="#e11d48" />}
    >
      <div className={containerStyle}>
        {/* Toolbar: Search + Add + Export */}
        <div className={toolbarStyle}>
          <div className={searchWrapperStyle}>
            <Input
              placeholder={t("emailing.ovhPage.searchPlaceholder")}
              value={search}
              onChange={(e) => setSearch(e.currentTarget.value)}
            />
            <div className={searchIconStyle}>
              <Search size={18} />
            </div>
          </div>

          <div className={toolbarActionsStyle}>
            <Button
              color="success"
              onClick={() => setIsAddModalOpen(true)}
            >
              <Plus size={18} className={css({ marginRight: "0.4rem" })} />
              {t("emailing.ovhPage.addButton")}
            </Button>

            <Button
              color="secondary"
              onClick={() =>
                void exportOVHList({ filter, search: debouncedSearch })
              }
            >
              <FileDown size={18} className={css({ marginRight: "0.4rem" })} />
              {isFilteredView
                ? t("emailing.ovhPage.exportFilteredButton")
                : t("emailing.ovhPage.exportButton")}
            </Button>
          </div>
        </div>

        {/* Quick cross-status filter chips */}
        <div className={chipsRowStyle} role="group" aria-label={t("emailing.ovhPage.columns.status")}>
          {FILTER_OPTIONS.map((option) => {
            const isActive = filter === option;
            const count = counts[option];
            return (
              <button
                key={option}
                type="button"
                aria-pressed={isActive}
                onClick={() => handleSelectFilter(option)}
                className={cx(
                  chipStyle,
                  getChipToneStyle(option, isActive, count),
                )}
              >
                <span>{t(`emailing.ovhPage.filters.${option}`)}</span>
                <span className={chipCountStyle}>{count}</span>
              </button>
            );
          })}
        </div>

        {/* Feedback banner */}
        {feedback && (
          <div
            role="status"
            className={cx(
              feedbackBannerStyle,
              feedback.tone === "success" && feedbackSuccessStyle,
              feedback.tone === "warning" && feedbackWarningStyle,
              feedback.tone === "error" && feedbackErrorStyle,
            )}
          >
            <div className={css({ display: "flex", flexDirection: "column", gap: "0.2rem" })}>
              <strong>{feedback.message}</strong>
              {feedback.detail && (
                <span className={css({ fontSize: "xs", opacity: 0.85 })}>
                  {feedback.detail}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className={dismissButtonStyle}
              aria-label="Fermer"
            >
              <X size={16} />
            </button>
          </div>
        )}

        {/* Contextual bulk actions bar */}
        {selectedEmails.length > 0 && (
          <div className={bulkBarStyle}>
            <span className={bulkCountStyle}>
              {t("emailing.ovhPage.bulkBar.selected", {
                count: selectedEmails.length,
              })}
            </span>

            <div className={bulkActionsStyle}>
              <Button
                color="info"
                onClick={() => handleRepatriate(selectedOvhOnlyEmails)}
                disabled={
                  selectedOvhOnlyEmails.length === 0 ||
                  repatriateMutation.isPending
                }
                isLoading={repatriateMutation.isPending}
              >
                <UserPlus size={16} className={css({ marginRight: "0.4rem" })} />
                {t("emailing.ovhPage.bulkBar.repatriate", {
                  count: selectedOvhOnlyEmails.length,
                })}
              </Button>

              <Button
                color="danger"
                onClick={() =>
                  setRemoveTarget({
                    mode: "bulk",
                    emails: selectedEmails,
                  })
                }
                disabled={isRemovePending}
              >
                <UserX size={16} className={css({ marginRight: "0.4rem" })} />
                {t("emailing.ovhPage.bulkBar.remove", {
                  count: selectedEmails.length,
                })}
              </Button>

              <Button
                color="secondary"
                onClick={() => setSelectedByEmail({})}
              >
                {t("emailing.ovhPage.bulkBar.clear")}
              </Button>
            </div>
          </div>
        )}

        {/* Subscribers table */}
        {isError ? (
          <div className={errorStateStyle} role="alert">
            <div className={errorStateMessageStyle}>
              <AlertTriangle size={18} />
              <span>{t("emailing.ovhPage.loadError")}</span>
            </div>
            <Button
              color="secondary"
              onClick={() => void refetch()}
              disabled={isFetching}
            >
              <RefreshCw
                size={16}
                className={css({ marginRight: "0.4rem" })}
              />
              {t("emailing.ovhPage.retry")}
            </Button>
          </div>
        ) : (
          <>
            <div className={resultsMetaStyle}>
              <span>
                {isPending
                  ? t("common.table.loading")
                  : t("emailing.ovhPage.resultsCount", {
                      count: pagination.total,
                    })}
              </span>
              {(isPending || isFetching) && (
                <span className={fetchingStatusStyle}>
                  <Spinner size={15} color="amcoeurRose" inline />
                  {!isPending && <span>{t("common.table.updating")}</span>}
                </span>
              )}
            </div>

            {!isPending && items.length === 0 ? (
              <div className={emptyStateStyle}>
                {t("emailing.ovhPage.empty")}
              </div>
            ) : (
              <Table
                isLoading={isPending}
                isFetching={isFetching}
                loadingLabel={
                  isPending
                    ? t("common.table.loading")
                    : t("common.table.updating")
                }
              >
                <thead>
                  <tr>
                    <th style={{ width: "44px" }}>
                      <input
                        type="checkbox"
                        checked={isAllOnPageSelected}
                        onChange={handleToggleSelectAllOnPage}
                        aria-label={t("emailing.ovhPage.selectAllAria")}
                        className={checkboxStyle}
                        disabled={isPending}
                      />
                    </th>
                    <th>{t("emailing.ovhPage.columns.email")}</th>
                    <th>{t("emailing.ovhPage.columns.contact")}</th>
                    <th>{t("emailing.ovhPage.columns.status")}</th>
                    <th style={{ width: "110px" }}>
                      {t("emailing.ovhPage.columns.actions")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {isPending ? (
                    <TableSkeletonRows columns={5} rows={6} />
                  ) : (
                    items.map((item) => {
                      const isSelected = Boolean(selectedByEmail[item.email]);
                      const fullName = [item.firstName, item.lastName]
                        .filter(Boolean)
                        .join(" ")
                        .trim();
                      const hasLocalContact = Boolean(item.contactId);

                      return (
                        <tr key={item.email}>
                          <td>
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => handleToggleRow(item)}
                              aria-label={t("emailing.ovhPage.selectRowAria", {
                                email: item.email,
                              })}
                              className={checkboxStyle}
                            />
                          </td>
                          <td className={emailCellStyle}>{item.email}</td>
                          <td>
                            {hasLocalContact ? (
                              <span>{fullName || item.email}</span>
                            ) : (
                              <span className={mutedTextStyle}>
                                {t("emailing.ovhPage.noLocalContact")}
                              </span>
                            )}
                          </td>
                          <td>
                            <span
                              className={cx(
                                statusBadgeStyle,
                                getStatusBadgeToneStyle(item.status),
                              )}
                            >
                              {t(`emailing.ovhPage.statuses.${item.status}`)}
                            </span>
                          </td>
                          <td>
                            <div className={rowActionsStyle}>
                              {item.status === "ovh_only" && (
                                <button
                                  type="button"
                                  onClick={() => handleRepatriate([item.email])}
                                  className={repatriateRowButtonStyle}
                                  title={t("emailing.ovhPage.actions.repatriateTitle")}
                                  aria-label={t("emailing.ovhPage.actions.repatriateTitle")}
                                  disabled={repatriateMutation.isPending}
                                >
                                  <UserPlus size={16} />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  setRemoveTarget({
                                    mode: "single",
                                    emails: [item.email],
                                  })
                                }
                                className={removeRowButtonStyle}
                                title={t("emailing.ovhPage.actions.unsubscribeTitle")}
                                aria-label={t("emailing.ovhPage.actions.unsubscribeTitle")}
                                disabled={isRemovePending}
                              >
                                <UserX size={16} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </Table>
            )}

            {!isPending && pagination.pages > 1 && (
              <div className={paginationWrapperStyle}>
                <Pagination
                  currentPage={pagination.page}
                  setPage={setPage}
                  totalPages={pagination.pages}
                />
              </div>
            )}
          </>
        )}
      </div>

      <AddOvhSubscriberModal
        isVisible={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onAdded={handleAddedSubscriber}
      />

      <RemoveOvhSubscribersModal
        emails={removeTarget?.emails ?? []}
        isLoading={isRemovePending}
        onClose={() => setRemoveTarget(null)}
        onConfirm={handleConfirmRemove}
      />
    </Card>
  );
}

const getChipToneStyle = (
  option: OvhSubscriberFilter,
  isActive: boolean,
  count: number,
) => {
  if (option === "unsubscribed_on_ovh") {
    if (isActive) {
      return css({
        backgroundColor: "rgba(239, 68, 68, 0.25)",
        borderColor: "#ef4444",
        color: "#fecaca",
      });
    }
    if (count > 0) {
      return css({
        borderColor: "rgba(239, 68, 68, 0.45)",
        color: "#fca5a5",
      });
    }
  }

  if (option === "ovh_only") {
    if (isActive) {
      return css({
        backgroundColor: "rgba(245, 158, 11, 0.22)",
        borderColor: "#f59e0b",
        color: "#fde68a",
      });
    }
  }

  if (option === "synced") {
    if (isActive) {
      return css({
        backgroundColor: "rgba(16, 185, 129, 0.22)",
        borderColor: "#10b981",
        color: "#a7f3d0",
      });
    }
  }

  if (isActive) {
    return css({
      backgroundColor: "rgba(225, 29, 72, 0.22)",
      borderColor: "amcoeurRose",
      color: "white",
    });
  }

  return "";
};

const getStatusBadgeToneStyle = (status: OvhSubscriberStatus) => {
  switch (status) {
    case "unsubscribed_on_ovh":
      return css({
        backgroundColor: "rgba(239, 68, 68, 0.18)",
        borderColor: "rgba(239, 68, 68, 0.45)",
        color: "#fca5a5",
      });
    case "ovh_only":
      return css({
        backgroundColor: "rgba(245, 158, 11, 0.16)",
        borderColor: "rgba(245, 158, 11, 0.45)",
        color: "#fcd34d",
      });
    case "synced":
      return css({
        backgroundColor: "rgba(16, 185, 129, 0.16)",
        borderColor: "rgba(16, 185, 129, 0.4)",
        color: "#6ee7b7",
      });
  }
};

const containerStyle = css({
  display: "flex",
  flexDirection: "column",
  gap: "1.25rem",
});

const toolbarStyle = css({
  display: "flex",
  flexWrap: "wrap",
  justifyContent: "space-between",
  alignItems: "center",
  gap: "1rem",
});

const searchWrapperStyle = css({
  position: "relative",
  flex: "1 1 280px",
  maxWidth: "420px",
});

const searchIconStyle = css({
  position: "absolute",
  right: "12px",
  top: "50%",
  transform: "translateY(-50%)",
  color: "rgba(255, 255, 255, 0.3)",
  pointerEvents: "none",
});

const toolbarActionsStyle = css({
  display: "flex",
  flexWrap: "wrap",
  gap: "0.75rem",
});

const chipsRowStyle = css({
  display: "flex",
  flexWrap: "wrap",
  gap: "0.6rem",
});

const chipStyle = css({
  display: "inline-flex",
  alignItems: "center",
  gap: "0.5rem",
  padding: "0.45rem 0.9rem",
  borderRadius: "9999px",
  border: "1px solid rgba(255, 255, 255, 0.12)",
  backgroundColor: "rgba(255, 255, 255, 0.04)",
  color: "rgba(255, 255, 255, 0.78)",
  fontSize: "xs",
  fontWeight: "600",
  cursor: "pointer",
  transition: "all 0.2s",
  "&:hover": {
    backgroundColor: "rgba(255, 255, 255, 0.08)",
    color: "white",
  },
});

const chipCountStyle = css({
  padding: "0.1rem 0.45rem",
  borderRadius: "9999px",
  backgroundColor: "rgba(0, 0, 0, 0.28)",
  fontSize: "11px",
  fontWeight: "700",
});

const feedbackBannerStyle = css({
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: "1rem",
  padding: "0.85rem 1rem",
  borderRadius: "12px",
  fontSize: "sm",
  border: "1px solid transparent",
});

const feedbackSuccessStyle = css({
  backgroundColor: "rgba(16, 185, 129, 0.12)",
  borderColor: "rgba(16, 185, 129, 0.35)",
  color: "#a7f3d0",
});

const feedbackWarningStyle = css({
  backgroundColor: "rgba(245, 158, 11, 0.12)",
  borderColor: "rgba(245, 158, 11, 0.35)",
  color: "#fde68a",
});

const feedbackErrorStyle = css({
  backgroundColor: "rgba(239, 68, 68, 0.12)",
  borderColor: "rgba(239, 68, 68, 0.35)",
  color: "#fca5a5",
});

const dismissButtonStyle = css({
  background: "transparent",
  border: "none",
  color: "inherit",
  cursor: "pointer",
  padding: "4px",
  opacity: 0.75,
  "&:hover": {
    opacity: 1,
  },
});

const bulkBarStyle = css({
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  justifyContent: "space-between",
  gap: "1rem",
  padding: "0.85rem 1rem",
  borderRadius: "12px",
  backgroundColor: "rgba(225, 29, 72, 0.1)",
  border: "1px solid rgba(225, 29, 72, 0.35)",
});

const bulkCountStyle = css({
  fontSize: "sm",
  fontWeight: "bold",
  color: "white",
});

const bulkActionsStyle = css({
  display: "flex",
  flexWrap: "wrap",
  gap: "0.6rem",
});

const fetchingStatusStyle = css({
  display: "inline-flex",
  alignItems: "center",
  gap: "0.4rem",
  color: "amcoeurPale",
});

const resultsMetaStyle = css({
  display: "flex",
  alignItems: "center",
  gap: "0.6rem",
  fontSize: "xs",
  color: "rgba(255, 255, 255, 0.55)",
});

const emptyStateStyle = css({
  padding: "2.5rem 1.5rem",
  textAlign: "center",
  color: "rgba(255, 255, 255, 0.45)",
  fontSize: "sm",
  borderRadius: "12px",
  border: "1px dashed rgba(255, 255, 255, 0.12)",
});

const errorStateStyle = css({
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  justifyContent: "space-between",
  gap: "1rem",
  padding: "1.25rem 1.5rem",
  borderRadius: "12px",
  backgroundColor: "rgba(239, 68, 68, 0.1)",
  border: "1px solid rgba(239, 68, 68, 0.35)",
  color: "#fca5a5",
  fontSize: "sm",
});

const errorStateMessageStyle = css({
  display: "flex",
  alignItems: "center",
  gap: "0.6rem",
  fontWeight: "600",
});

const checkboxStyle = css({
  width: "16px",
  height: "16px",
  accentColor: "#e11d48",
  cursor: "pointer",
});

const emailCellStyle = css({
  fontFamily: "mono",
  fontSize: "sm!",
  wordBreak: "break-all",
});

const mutedTextStyle = css({
  color: "rgba(255, 255, 255, 0.4)",
  fontStyle: "italic",
  fontSize: "xs",
});

const statusBadgeStyle = css({
  display: "inline-flex",
  alignItems: "center",
  padding: "0.25rem 0.65rem",
  borderRadius: "9999px",
  border: "1px solid transparent",
  fontSize: "xs",
  fontWeight: "600",
  whiteSpace: "nowrap",
});

const rowActionsStyle = css({
  display: "flex",
  alignItems: "center",
  gap: "0.4rem",
});

const repatriateRowButtonStyle = css({
  background: "transparent",
  border: "none",
  color: "rgba(147, 197, 253, 0.75)",
  cursor: "pointer",
  padding: "6px",
  borderRadius: "6px",
  transition: "all 0.2s",
  "&:hover": {
    color: "#60a5fa",
    backgroundColor: "rgba(59, 130, 246, 0.15)",
  },
  "&:disabled": {
    opacity: 0.4,
    cursor: "not-allowed",
  },
});

const removeRowButtonStyle = css({
  background: "transparent",
  border: "none",
  color: "rgba(255, 255, 255, 0.4)",
  cursor: "pointer",
  padding: "6px",
  borderRadius: "6px",
  transition: "all 0.2s",
  "&:hover": {
    color: "#f87171",
    backgroundColor: "rgba(239, 68, 68, 0.15)",
  },
  "&:disabled": {
    opacity: 0.4,
    cursor: "not-allowed",
  },
});

const paginationWrapperStyle = css({
  display: "flex",
  justifyContent: "center",
  marginTop: "0.5rem",
});

export default OvhSubscribersPage;
