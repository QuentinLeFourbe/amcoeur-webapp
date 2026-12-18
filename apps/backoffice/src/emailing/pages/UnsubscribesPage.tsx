import {
  AlertTriangle,
  FileDown,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  UserX,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useDebounceValue } from "usehooks-ts";

import { css, cx } from "../../../styled-system/css";
import Button from "../../global/components/atoms/Button/Button";
import Card from "../../global/components/atoms/Card/Card";
import Input from "../../global/components/atoms/Input/Input";
import Spinner from "../../global/components/atoms/Spinner/Spinner";
import Table from "../../global/components/atoms/Table/Table";
import Modal from "../../global/components/molecules/Modal/Modal";
import Pagination from "../../global/components/molecules/Pagination/Pagination";
import { exportUnsubscribes } from "../api/contact";
import { AddUnsubscribeModal } from "../components/AddUnsubscribeModal";
import {
  useGetUnsubscribes,
  useRemoveSubscriber,
  useRemoveUnsubscribe,
} from "../hooks/useContacts";
import { AddUnsubscribeResponse } from "../types";

const PAGE_LIMIT = 25;

type FeedbackBannerState = {
  tone: "success" | "warning" | "error";
  message: string;
} | null;

function UnsubscribesPage() {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [debouncedSearch] = useDebounceValue(search, 300);
  const [onlyPresentOnOvh, setOnlyPresentOnOvh] = useState(false);

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [emailToLift, setEmailToLift] = useState<string | null>(null);
  const [purgingEmail, setPurgingEmail] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<FeedbackBannerState>(null);

  const {
    data: unsubscribesData,
    isPending,
    isFetching,
    isError,
    refetch,
  } = useGetUnsubscribes(page, PAGE_LIMIT, debouncedSearch, onlyPresentOnOvh);

  const removeUnsubscribeMutation = useRemoveUnsubscribe();
  const removeFromOvhMutation = useRemoveSubscriber();

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, onlyPresentOnOvh]);

  const items = unsubscribesData?.data ?? [];
  const counts = unsubscribesData?.counts ?? {
    all: 0,
    presentOnOvh: 0,
  };
  const pagination = unsubscribesData?.pagination ?? {
    total: 0,
    page: 1,
    limit: PAGE_LIMIT,
    pages: 1,
  };

  const handleAddedUnsubscribe = (response: AddUnsubscribeResponse) => {
    if (response.alreadyUnsubscribed && !response.removedFromOvh) {
      setFeedback({
        tone: "warning",
        message: t("emailing.unsubscribesPage.feedback.alreadyUnsubscribed", {
          email: response.email,
        }),
      });
      return;
    }

    setFeedback({
      tone: "success",
      message: response.removedFromOvh
        ? t("emailing.unsubscribesPage.feedback.addedAndRemovedFromOvh", {
            email: response.email,
          })
        : t("emailing.unsubscribesPage.feedback.added", {
            email: response.email,
          }),
    });
  };

  const handlePurgeFromOvh = (email: string) => {
    setPurgingEmail(email);
    removeFromOvhMutation.mutate(
      { email, addToUnsubscribes: false },
      {
        onSuccess: () => {
          setPurgingEmail(null);
          setFeedback({
            tone: "success",
            message: t("emailing.unsubscribesPage.feedback.purgedFromOvh", {
              email,
            }),
          });
        },
        onError: () => {
          setPurgingEmail(null);
          setFeedback({
            tone: "error",
            message: t("emailing.unsubscribesPage.feedback.genericError"),
          });
        },
      },
    );
  };

  const handleConfirmLift = () => {
    if (!emailToLift) {
      return;
    }
    const targetEmail = emailToLift;
    removeUnsubscribeMutation.mutate(targetEmail, {
      onSuccess: () => {
        setEmailToLift(null);
        setFeedback({
          tone: "success",
          message: t("emailing.unsubscribesPage.feedback.lifted", {
            email: targetEmail,
          }),
        });
      },
      onError: () => {
        setEmailToLift(null);
        setFeedback({
          tone: "error",
          message: t("emailing.unsubscribesPage.feedback.genericError"),
        });
      },
    });
  };

  return (
    <Card
      title={t("emailing.unsubscribesPage.title")}
      description={
        isPending
          ? t("emailing.header.freshness.loading")
          : t("emailing.unsubscribesPage.description", {
              count: counts.all,
            })
      }
      icon={<UserX size={24} color="#e11d48" />}
    >
      <div className={containerStyle}>
        {/* Toolbar: Search + Add + Export */}
        <div className={toolbarStyle}>
          <div className={searchWrapperStyle}>
            <Input
              placeholder={t("emailing.unsubscribesPage.searchPlaceholder")}
              value={search}
              onChange={(e) => setSearch(e.currentTarget.value)}
            />
            <div className={searchIconStyle}>
              <Search size={18} />
            </div>
          </div>

          <div className={toolbarActionsStyle}>
            <Button
              color="danger"
              onClick={() => setIsAddModalOpen(true)}
            >
              <Plus size={18} className={css({ marginRight: "0.4rem" })} />
              {t("emailing.unsubscribesPage.addButton")}
            </Button>

            <Button
              color="secondary"
              onClick={() => void exportUnsubscribes()}
            >
              <FileDown size={18} className={css({ marginRight: "0.4rem" })} />
              {t("emailing.unsubscribesPage.exportButton")}
            </Button>
          </div>
        </div>

        {/* Toggle filter for OVH anomalies */}
        <div className={filtersRowStyle}>
          <button
            type="button"
            aria-pressed={onlyPresentOnOvh}
            onClick={() => {
              setPage(1);
              setOnlyPresentOnOvh((prev) => !prev);
            }}
            className={cx(
              anomalyToggleStyle,
              onlyPresentOnOvh
                ? anomalyToggleActiveStyle
                : counts.presentOnOvh > 0 && anomalyToggleAlertStyle,
            )}
          >
            <ShieldAlert size={15} />
            <span>{t("emailing.unsubscribesPage.onlyOnOvhFilter")}</span>
            <span className={chipCountStyle}>{counts.presentOnOvh}</span>
          </button>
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
            <strong>{feedback.message}</strong>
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

        {/* Table / Loading / Error / Empty */}
        {isPending ? (
          <div className={loadingWrapperStyle}>
            <Spinner color="amcoeurRose" />
          </div>
        ) : isError ? (
          <div className={errorStateStyle} role="alert">
            <div className={errorStateMessageStyle}>
              <AlertTriangle size={18} />
              <span>{t("emailing.unsubscribesPage.loadError")}</span>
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
              {t("emailing.unsubscribesPage.retry")}
            </Button>
          </div>
        ) : (
          <>
            <div className={resultsMetaStyle}>
              <span>
                {t("emailing.unsubscribesPage.resultsCount", {
                  count: pagination.total,
                })}
              </span>
              {isFetching && <Spinner size={16} color="amcoeurRose" inline />}
            </div>

            {items.length === 0 ? (
              <div className={emptyStateStyle}>
                {t("emailing.unsubscribesPage.empty")}
              </div>
            ) : (
              <Table>
                <thead>
                  <tr>
                    <th>{t("emailing.unsubscribesPage.columns.email")}</th>
                    <th>
                      {t("emailing.unsubscribesPage.columns.unsubscribedAt")}
                    </th>
                    <th>
                      {t("emailing.unsubscribesPage.columns.sentToAdmin")}
                    </th>
                    <th>{t("emailing.unsubscribesPage.columns.ovhStatus")}</th>
                    <th style={{ width: "190px" }}>
                      {t("emailing.unsubscribesPage.columns.actions")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => {
                    const isPurgingRow =
                      purgingEmail === item.email &&
                      removeFromOvhMutation.isPending;

                    return (
                      <tr key={item.email}>
                        <td className={emailCellStyle}>{item.email}</td>
                        <td>
                          {new Date(item.unsubscribedAt).toLocaleDateString(
                            "fr-FR",
                          )}
                        </td>
                        <td>
                          <span
                            className={cx(
                              badgeStyle,
                              item.sentToAdmin
                                ? adminSentBadgeStyle
                                : adminPendingBadgeStyle,
                            )}
                          >
                            {item.sentToAdmin
                              ? t("emailing.unsubscribesPage.adminStatus.sent")
                              : t(
                                  "emailing.unsubscribesPage.adminStatus.pending",
                                )}
                          </span>
                        </td>
                        <td>
                          <span
                            className={cx(
                              badgeStyle,
                              item.isPresentOnOvh
                                ? ovhPresentBadgeStyle
                                : ovhCleanBadgeStyle,
                            )}
                          >
                            {item.isPresentOnOvh
                              ? t("emailing.unsubscribesPage.ovhStatus.present")
                              : t("emailing.unsubscribesPage.ovhStatus.clean")}
                          </span>
                        </td>
                        <td>
                          <div className={rowActionsStyle}>
                            {item.isPresentOnOvh && (
                              <button
                                type="button"
                                onClick={() => handlePurgeFromOvh(item.email)}
                                className={purgeRowButtonStyle}
                                title={t(
                                  "emailing.unsubscribesPage.actions.purgeFromOvhTitle",
                                )}
                                disabled={removeFromOvhMutation.isPending}
                              >
                                {isPurgingRow ? (
                                  <Spinner
                                    size={14}
                                    color="currentColor"
                                    inline
                                  />
                                ) : (
                                  <ShieldAlert size={14} />
                                )}
                                <span>
                                  {t(
                                    "emailing.unsubscribesPage.actions.purgeFromOvh",
                                  )}
                                </span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => setEmailToLift(item.email)}
                              className={liftRowButtonStyle}
                              title={t(
                                "emailing.unsubscribesPage.actions.liftTitle",
                              )}
                              aria-label={t(
                                "emailing.unsubscribesPage.actions.liftTitle",
                              )}
                              disabled={removeUnsubscribeMutation.isPending}
                            >
                              <RotateCcw size={16} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            )}

            {pagination.pages > 1 && (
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

      <AddUnsubscribeModal
        isVisible={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onAdded={handleAddedUnsubscribe}
      />

      <Modal
        isVisible={Boolean(emailToLift)}
        onClose={() => setEmailToLift(null)}
        title={t("emailing.unsubscribesPage.liftModal.title")}
        onConfirm={handleConfirmLift}
        confirmText={t("emailing.unsubscribesPage.liftModal.confirm")}
        variant="primary"
        isLoading={removeUnsubscribeMutation.isPending}
      >
        <div className={css({ display: "flex", flexDirection: "column", gap: "0.75rem" })}>
          <p>
            {t("emailing.unsubscribesPage.liftModal.body", {
              email: emailToLift ?? "",
            })}
          </p>
          <p className={liftWarningStyle}>
            {t("emailing.unsubscribesPage.liftModal.warning")}
          </p>
        </div>
      </Modal>
    </Card>
  );
}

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

const filtersRowStyle = css({
  display: "flex",
  flexWrap: "wrap",
  gap: "0.6rem",
});

const anomalyToggleStyle = css({
  display: "inline-flex",
  alignItems: "center",
  gap: "0.5rem",
  padding: "0.45rem 0.9rem",
  borderRadius: "9999px",
  border: "1px solid rgba(255, 255, 255, 0.14)",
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

const anomalyToggleAlertStyle = css({
  borderColor: "rgba(239, 68, 68, 0.45)",
  color: "#fca5a5",
});

const anomalyToggleActiveStyle = css({
  backgroundColor: "rgba(239, 68, 68, 0.25)",
  borderColor: "#ef4444",
  color: "#fecaca",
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

const loadingWrapperStyle = css({
  display: "flex",
  justifyContent: "center",
  padding: "2.5rem",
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

const emailCellStyle = css({
  fontFamily: "mono",
  fontSize: "sm!",
  wordBreak: "break-all",
});

const badgeStyle = css({
  display: "inline-flex",
  alignItems: "center",
  padding: "0.25rem 0.65rem",
  borderRadius: "9999px",
  border: "1px solid transparent",
  fontSize: "xs",
  fontWeight: "600",
  whiteSpace: "nowrap",
});

const adminSentBadgeStyle = css({
  backgroundColor: "rgba(16, 185, 129, 0.14)",
  borderColor: "rgba(16, 185, 129, 0.35)",
  color: "#6ee7b7",
});

const adminPendingBadgeStyle = css({
  backgroundColor: "rgba(255, 255, 255, 0.06)",
  borderColor: "rgba(255, 255, 255, 0.14)",
  color: "rgba(255, 255, 255, 0.65)",
});

const ovhPresentBadgeStyle = css({
  backgroundColor: "rgba(239, 68, 68, 0.2)",
  borderColor: "rgba(239, 68, 68, 0.5)",
  color: "#fca5a5",
});

const ovhCleanBadgeStyle = css({
  backgroundColor: "rgba(16, 185, 129, 0.12)",
  borderColor: "rgba(16, 185, 129, 0.3)",
  color: "#6ee7b7",
});

const rowActionsStyle = css({
  display: "flex",
  alignItems: "center",
  gap: "0.5rem",
});

const purgeRowButtonStyle = css({
  display: "inline-flex",
  alignItems: "center",
  gap: "0.35rem",
  padding: "0.35rem 0.65rem",
  borderRadius: "8px",
  border: "1px solid rgba(239, 68, 68, 0.45)",
  backgroundColor: "rgba(239, 68, 68, 0.14)",
  color: "#fecaca",
  fontSize: "xs",
  fontWeight: "600",
  cursor: "pointer",
  transition: "all 0.2s",
  "&:hover": {
    backgroundColor: "rgba(239, 68, 68, 0.25)",
    color: "white",
  },
  "&:disabled": {
    opacity: 0.45,
    cursor: "not-allowed",
  },
});

const liftRowButtonStyle = css({
  background: "transparent",
  border: "none",
  color: "rgba(255, 255, 255, 0.5)",
  cursor: "pointer",
  padding: "6px",
  borderRadius: "6px",
  transition: "all 0.2s",
  "&:hover": {
    color: "white",
    backgroundColor: "rgba(255, 255, 255, 0.1)",
  },
  "&:disabled": {
    opacity: 0.4,
    cursor: "not-allowed",
  },
});

const liftWarningStyle = css({
  padding: "0.75rem 1rem",
  borderRadius: "10px",
  backgroundColor: "rgba(245, 158, 11, 0.12)",
  border: "1px solid rgba(245, 158, 11, 0.35)",
  color: "#fde68a",
  fontSize: "xs",
  lineHeight: "relaxed",
});

const paginationWrapperStyle = css({
  display: "flex",
  justifyContent: "center",
  marginTop: "0.5rem",
});

export default UnsubscribesPage;
