import axios from "axios";
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  FileDown,
  FileUp,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Users2,
  UserX,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useDebounceValue } from "usehooks-ts";

import { css, cx } from "../../../styled-system/css";
import Button from "../../global/components/atoms/Button/Button";
import Card from "../../global/components/atoms/Card/Card";
import Input from "../../global/components/atoms/Input/Input";
import Spinner from "../../global/components/atoms/Spinner/Spinner";
import Table, { TableSkeletonRows } from "../../global/components/atoms/Table/Table";
import Modal from "../../global/components/molecules/Modal/Modal";
import Pagination from "../../global/components/molecules/Pagination/Pagination";
import { exportContacts } from "../api/contact";
import { ContactFormModal } from "../components/ContactFormModal";
import { ContactImportModal } from "../components/ContactImportModal";
import {
  useAddUnsubscribe,
  useDeleteContact,
  useGetContacts,
  useImportContacts,
} from "../hooks/useContacts";
import {
  ContactMailingStatus,
  ContactMailingStatusFilter,
  EnrichedContact,
} from "../types";

const PAGE_LIMIT = 20;

const STATUS_FILTERS: ContactMailingStatusFilter[] = [
  "all",
  "subscribed_ovh",
  "pending_sync",
  "unsubscribed",
  "invalid_email",
];

const extractImportError = (error: unknown, fallback: string): string => {
  if (axios.isAxiosError(error)) {
    const data: unknown = error.response?.data;
    if (typeof data === "string" && data.trim()) {
      return data;
    }
  }
  return fallback;
};

function ContactsDashboard() {
  const { t } = useTranslation();
  const [currentPage, setCurrentPage] = useState(1);
  const [search, setSearch] = useState("");
  const [debouncedSearch] = useDebounceValue(search, 300);
  const [statusFilter, setStatusFilter] =
    useState<ContactMailingStatusFilter>("all");
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Modals state
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [contactToEdit, setContactToEdit] = useState<EnrichedContact | null>(
    null,
  );
  const [contactToDelete, setContactToDelete] =
    useState<EnrichedContact | null>(null);
  const [contactToUnsubscribe, setContactToUnsubscribe] =
    useState<EnrichedContact | null>(null);
  const [unsubscribeFeedback, setUnsubscribeFeedback] = useState<{
    tone: "success" | "warning" | "error";
    message: string;
  } | null>(null);

  // Import report expandable toggles
  const [showBlacklistedDetails, setShowBlacklistedDetails] = useState(false);
  const [showImportErrors, setShowImportErrors] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const {
    data: contactsData,
    isPending: isPendingContacts,
    isFetching,
    isError,
    refetch,
  } = useGetContacts(currentPage, PAGE_LIMIT, debouncedSearch, statusFilter);

  const importMutation = useImportContacts();
  const deleteMutation = useDeleteContact();
  const addUnsubscribeMutation = useAddUnsubscribe();

  useEffect(() => {
    setCurrentPage(1);
  }, [debouncedSearch, statusFilter]);

  const handleImport = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      setIsImportModalOpen(false);
      setShowBlacklistedDetails(false);
      setShowImportErrors(false);
      importMutation.mutate(file);
    }
    event.target.value = "";
  };

  const handleExport = async () => {
    setExportError(null);
    setIsExporting(true);
    try {
      await exportContacts();
    } catch {
      setExportError(t("emailing.contactsPage.exportError"));
    } finally {
      setIsExporting(false);
    }
  };

  const handleOpenCreateModal = () => {
    setContactToEdit(null);
    setIsFormModalOpen(true);
  };

  const handleOpenEditModal = (contact: EnrichedContact) => {
    setContactToEdit(contact);
    setIsFormModalOpen(true);
  };

  const handleDelete = () => {
    if (contactToDelete?._id) {
      deleteMutation.mutate(contactToDelete._id, {
        onSuccess: () => setContactToDelete(null),
      });
    }
  };

  const handleConfirmUnsubscribe = () => {
    if (!contactToUnsubscribe) {
      return;
    }

    addUnsubscribeMutation.mutate(
      { email: contactToUnsubscribe.email },
      {
        onSuccess: (response) => {
          setContactToUnsubscribe(null);
          if (response.alreadyUnsubscribed && !response.removedFromOvh) {
            setUnsubscribeFeedback({
              tone: "warning",
              message: t(
                "emailing.contactsPage.unsubscribeFeedback.alreadyUnsubscribed",
                { email: response.email },
              ),
            });
            return;
          }
          setUnsubscribeFeedback({
            tone: "success",
            message: response.removedFromOvh
              ? t(
                  "emailing.contactsPage.unsubscribeFeedback.successWithOvh",
                  { email: response.email },
                )
              : t("emailing.contactsPage.unsubscribeFeedback.success", {
                  email: response.email,
                }),
          });
        },
        onError: () => {
          setContactToUnsubscribe(null);
          setUnsubscribeFeedback({
            tone: "error",
            message: t(
              "emailing.contactsPage.unsubscribeFeedback.genericError",
            ),
          });
        },
      },
    );
  };

  const items = contactsData?.data ?? [];
  const counts = contactsData?.counts ?? {
    all: 0,
    subscribed_ovh: 0,
    pending_sync: 0,
    unsubscribed: 0,
    invalid_email: 0,
  };
  const pagination = contactsData?.pagination ?? {
    total: 0,
    page: 1,
    limit: PAGE_LIMIT,
    pages: 1,
  };

  return (
    <Card
      title={t("emailing.contactsPage.title")}
      description={
        isPendingContacts
          ? t("emailing.header.freshness.loading")
          : t("emailing.contactsPage.description", {
              count: counts.all,
            })
      }
      icon={<Users2 size={24} color="#e11d48" />}
    >
      <div className={containerStyle}>
        {/* Toolbar: Search + Add + Import + Export */}
        <div className={toolbarStyle}>
          <div className={searchWrapperStyle}>
            <Input
              placeholder={t("emailing.contactsPage.searchPlaceholder")}
              value={search}
              onChange={(e) => setSearch(e.currentTarget.value)}
            />
            <div className={searchIconStyle}>
              <Search size={18} />
            </div>
          </div>

          <div className={toolbarActionsStyle}>
            <Button color="success" onClick={handleOpenCreateModal}>
              <Plus size={18} className={css({ marginRight: "0.4rem" })} />
              {t("emailing.contactsPage.addButton")}
            </Button>

            <input
              type="file"
              ref={fileInputRef}
              onChange={handleImport}
              accept=".csv, .xlsx, .xls"
              style={{ display: "none" }}
            />
            <Button
              color="primary"
              onClick={() => setIsImportModalOpen(true)}
              disabled={importMutation.isPending}
            >
              <FileUp size={18} className={css({ marginRight: "0.4rem" })} />
              {importMutation.isPending
                ? t("emailing.contactsPage.importingButton")
                : t("emailing.contactsPage.importButton")}
            </Button>

            <Button
              color="secondary"
              onClick={() => void handleExport()}
              disabled={isExporting}
              isLoading={isExporting}
            >
              <FileDown size={18} className={css({ marginRight: "0.4rem" })} />
              {isExporting
                ? t("emailing.contactsPage.exportingButton")
                : t("emailing.contactsPage.exportButton")}
            </Button>
          </div>
        </div>

        {/* Mailing status filter chips */}
        <div
          className={chipsRowStyle}
          role="group"
          aria-label={t("emailing.contactsPage.columns.mailingStatus")}
        >
          {STATUS_FILTERS.filter(
            (option) =>
              option !== "invalid_email" ||
              counts.invalid_email > 0 ||
              statusFilter === "invalid_email",
          ).map((option) => {
            const isActive = statusFilter === option;
            const count = counts[option];
            return (
              <button
                key={option}
                type="button"
                aria-pressed={isActive}
                onClick={() => {
                  setCurrentPage(1);
                  setStatusFilter(option);
                }}
                className={cx(chipStyle, getChipToneStyle(option, isActive))}
              >
                <span>{t(`emailing.contactsPage.filters.${option}`)}</span>
                <span className={chipCountStyle}>{count}</span>
              </button>
            );
          })}
        </div>

        {/* OVH availability notice */}
        {contactsData && contactsData.ovhStatusAvailable === false && (
          <div className={warningBannerStyle} role="status">
            <AlertTriangle size={16} />
            <span>{t("emailing.contactsPage.ovhStatusUnavailable")}</span>
          </div>
        )}

        {/* Import feedback section */}
        {importMutation.isPending && (
          <div className={importingRowStyle}>
            <Spinner size={20} color="#e11d48" inline />
            <span>{t("emailing.contactsPage.importFeedback.inProgress")}</span>
          </div>
        )}

        {!importMutation.isPending &&
          importMutation.isSuccess &&
          importMutation.data && (
            <div className={importSummaryBoxStyle} role="status">
              <div className={css({ color: "green.400", fontSize: "sm", fontWeight: "bold" })}>
                {t("emailing.contactsPage.importFeedback.success", {
                  imported: importMutation.data.summary.imported,
                  updated: importMutation.data.summary.updated,
                })}
              </div>

              {importMutation.data.summary.blacklistedCount > 0 && (
                <div className={blacklistedNoticeStyle}>
                  <div className={noticeHeaderStyle}>
                    <div className={css({ display: "flex", alignItems: "center", gap: "0.45rem" })}>
                      <AlertTriangle size={15} />
                      <span>
                        {t(
                          "emailing.contactsPage.importFeedback.blacklistedWarning",
                          {
                            count: importMutation.data.summary.blacklistedCount,
                          },
                        )}
                      </span>
                    </div>
                    {importMutation.data.summary.blacklistedEmails.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setShowBlacklistedDetails((prev) => !prev)
                        }
                        className={toggleDetailButtonStyle}
                      >
                        {showBlacklistedDetails ? (
                          <>
                            <ChevronUp size={14} />
                            <span>
                              {t(
                                "emailing.contactsPage.importFeedback.hideBlacklisted",
                              )}
                            </span>
                          </>
                        ) : (
                          <>
                            <ChevronDown size={14} />
                            <span>
                              {t(
                                "emailing.contactsPage.importFeedback.showBlacklisted",
                                {
                                  count:
                                    importMutation.data.summary
                                      .blacklistedCount,
                                },
                              )}
                            </span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                  {showBlacklistedDetails && (
                    <ul className={detailListStyle}>
                      {importMutation.data.summary.blacklistedEmails.map(
                        (email) => (
                          <li key={email} className={css({ fontFamily: "mono" })}>
                            {email}
                          </li>
                        ),
                      )}
                    </ul>
                  )}
                </div>
              )}

              {importMutation.data.summary.errors > 0 && (
                <div className={importErrorsNoticeStyle}>
                  <div className={noticeHeaderStyle}>
                    <span>
                      {t("emailing.contactsPage.importFeedback.errorsCount", {
                        count: importMutation.data.summary.errors,
                      })}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowImportErrors((prev) => !prev)}
                      className={toggleDetailButtonStyle}
                    >
                      {showImportErrors ? (
                        <>
                          <ChevronUp size={14} />
                          <span>
                            {t("emailing.contactsPage.importFeedback.hideErrors")}
                          </span>
                        </>
                      ) : (
                        <>
                          <ChevronDown size={14} />
                          <span>
                            {t("emailing.contactsPage.importFeedback.showErrors", {
                              count: importMutation.data.summary.errors,
                            })}
                          </span>
                        </>
                      )}
                    </button>
                  </div>
                  {showImportErrors && (
                    <ul className={detailListStyle}>
                      {importMutation.data.summary.details.map(
                        (detail, index) => (
                          <li key={index}>
                            {detail.row
                              ? `${t("emailing.contactsPage.importFeedback.rowLabel", { row: detail.row })}: `
                              : ""}
                            {detail.email ? `${detail.email} - ` : ""}
                            {detail.error}
                          </li>
                        ),
                      )}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}

        {!importMutation.isPending && importMutation.isError && (
          <div className={errorBannerStyle} role="alert">
            {extractImportError(
              importMutation.error,
              t("emailing.contactsPage.importFeedback.genericError"),
            )}
          </div>
        )}

        {exportError && (
          <div className={errorBannerStyle} role="alert">
            {exportError}
          </div>
        )}

        {unsubscribeFeedback && (
          <div
            role={unsubscribeFeedback.tone === "error" ? "alert" : "status"}
            className={cx(
              feedbackBannerStyle,
              unsubscribeFeedback.tone === "success" && feedbackSuccessStyle,
              unsubscribeFeedback.tone === "warning" && feedbackWarningStyle,
              unsubscribeFeedback.tone === "error" && feedbackErrorStyle,
            )}
          >
            <strong>{unsubscribeFeedback.message}</strong>
            <button
              type="button"
              onClick={() => setUnsubscribeFeedback(null)}
              className={dismissButtonStyle}
              aria-label="Fermer"
            >
              <X size={16} />
            </button>
          </div>
        )}

        {/* Contacts table / loading / error / empty */}
        {isError ? (
          <div className={errorStateStyle} role="alert">
            <div className={errorStateMessageStyle}>
              <AlertTriangle size={18} />
              <span>{t("emailing.contactsPage.loadError")}</span>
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
              {t("emailing.contactsPage.retry")}
            </Button>
          </div>
        ) : (
          <>
            <div className={resultsMetaStyle}>
              <span>
                {isPendingContacts
                  ? t("common.table.loading")
                  : t("emailing.contactsPage.resultsCount", {
                      count: pagination.total,
                    })}
              </span>
              {(isPendingContacts || isFetching) && (
                <span className={fetchingStatusStyle}>
                  <Spinner size={15} color="amcoeurRose" inline />
                  {!isPendingContacts && <span>{t("common.table.updating")}</span>}
                </span>
              )}
            </div>

            {!isPendingContacts && items.length === 0 ? (
              <div className={emptyStateStyle}>
                {t("emailing.contactsPage.empty")}
              </div>
            ) : (
              <Table
                isLoading={isPendingContacts}
                isFetching={isFetching}
                loadingLabel={
                  isPendingContacts
                    ? t("common.table.loading")
                    : t("common.table.updating")
                }
              >
                <thead>
                  <tr>
                    <th>{t("emailing.contactsPage.columns.lastName")}</th>
                    <th>{t("emailing.contactsPage.columns.firstName")}</th>
                    <th>{t("emailing.contactsPage.columns.email")}</th>
                    <th>{t("emailing.contactsPage.columns.city")}</th>
                    <th>{t("emailing.contactsPage.columns.mailingStatus")}</th>
                    <th>{t("emailing.contactsPage.columns.createdAt")}</th>
                    <th style={{ width: "124px" }}>
                      {t("emailing.contactsPage.columns.actions")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {isPendingContacts ? (
                    <TableSkeletonRows columns={7} rows={6} />
                  ) : (
                    items.map((contact) => (
                      <tr key={contact._id ?? contact.email}>
                        <td>{contact.lastName || "—"}</td>
                        <td>{contact.firstName || "—"}</td>
                        <td className={emailCellStyle}>{contact.email}</td>
                        <td>{contact.city || "—"}</td>
                        <td>
                          <span
                            className={cx(
                              statusBadgeStyle,
                              getStatusBadgeStyle(contact.mailingStatus),
                            )}
                          >
                            {t(
                              `emailing.contactsPage.statuses.${contact.mailingStatus}`,
                            )}
                          </span>
                        </td>
                        <td>
                          {new Date(contact.createdAt).toLocaleDateString("fr-FR")}
                        </td>
                        <td>
                          <div className={rowActionsStyle}>
                            <button
                              type="button"
                              onClick={() => handleOpenEditModal(contact)}
                              className={editButtonStyle}
                              title={t("emailing.contactsPage.actions.editTitle")}
                              aria-label={t(
                                "emailing.contactsPage.actions.editTitle",
                              )}
                            >
                              <Pencil size={16} />
                            </button>
                            {contact.mailingStatus !== "unsubscribed" &&
                              contact.mailingStatus !== "invalid_email" && (
                              <button
                                type="button"
                                onClick={() => setContactToUnsubscribe(contact)}
                                className={unsubscribeButtonStyle}
                                title={t(
                                  "emailing.contactsPage.actions.unsubscribeTitle",
                                )}
                                aria-label={t(
                                  "emailing.contactsPage.actions.unsubscribeTitle",
                                )}
                                disabled={addUnsubscribeMutation.isPending}
                              >
                                <UserX size={16} />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setContactToDelete(contact)}
                              className={removeButtonStyle}
                              title={t(
                                "emailing.contactsPage.actions.deleteTitle",
                              )}
                              aria-label={t(
                                "emailing.contactsPage.actions.deleteTitle",
                              )}
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </Table>
            )}

            {!isPendingContacts && pagination.pages > 1 && (
              <div className={paginationWrapperStyle}>
                <Pagination
                  currentPage={pagination.page}
                  setPage={setCurrentPage}
                  totalPages={pagination.pages}
                />
              </div>
            )}
          </>
        )}
      </div>

      <ContactFormModal
        isVisible={isFormModalOpen}
        contactToEdit={contactToEdit}
        onClose={() => {
          setIsFormModalOpen(false);
          setContactToEdit(null);
        }}
      />

      <ContactImportModal
        isVisible={isImportModalOpen}
        isImporting={importMutation.isPending}
        onClose={() => setIsImportModalOpen(false)}
        onSelectFile={() => fileInputRef.current?.click()}
      />

      <Modal
        isVisible={Boolean(contactToDelete)}
        onClose={() => setContactToDelete(null)}
        title={t("emailing.contactsPage.deleteModal.title")}
        onConfirm={handleDelete}
        confirmText={t("emailing.contactsPage.deleteModal.confirm")}
        variant="danger"
        isLoading={deleteMutation.isPending}
      >
        <p>
          {t("emailing.contactsPage.deleteModal.body", {
            email: contactToDelete?.email ?? "",
          })}
        </p>
        <p className={css({ marginTop: "0.5rem", fontSize: "xs", color: "rgba(255,255,255,0.45)" })}>
          {t("emailing.contactsPage.deleteModal.hint")}
        </p>
      </Modal>

      <Modal
        isVisible={Boolean(contactToUnsubscribe)}
        onClose={() => setContactToUnsubscribe(null)}
        title={t("emailing.contactsPage.unsubscribeModal.title")}
        onConfirm={handleConfirmUnsubscribe}
        confirmText={t("emailing.contactsPage.unsubscribeModal.confirm")}
        variant="danger"
        isLoading={addUnsubscribeMutation.isPending}
      >
        <p>
          {t("emailing.contactsPage.unsubscribeModal.body", {
            email: contactToUnsubscribe?.email ?? "",
          })}
        </p>
        <p className={css({ marginTop: "0.5rem", fontSize: "xs", color: "rgba(255,255,255,0.55)" })}>
          {t("emailing.contactsPage.unsubscribeModal.hint")}
        </p>
      </Modal>
    </Card>
  );
}

const getChipToneStyle = (
  option: ContactMailingStatusFilter,
  isActive: boolean,
) => {
  if (!isActive) {
    return "";
  }
  switch (option) {
    case "subscribed_ovh":
      return css({
        backgroundColor: "rgba(16, 185, 129, 0.22)",
        borderColor: "#10b981",
        color: "#a7f3d0",
      });
    case "pending_sync":
      return css({
        backgroundColor: "rgba(245, 158, 11, 0.22)",
        borderColor: "#f59e0b",
        color: "#fde68a",
      });
    case "unsubscribed":
      return css({
        backgroundColor: "rgba(239, 68, 68, 0.25)",
        borderColor: "#ef4444",
        color: "#fecaca",
      });
    case "invalid_email":
      return css({
        backgroundColor: "rgba(234, 88, 12, 0.28)",
        borderColor: "#f97316",
        color: "#fed7aa",
      });
    default:
      return css({
        backgroundColor: "rgba(225, 29, 72, 0.22)",
        borderColor: "amcoeurRose",
        color: "white",
      });
  }
};

const getStatusBadgeStyle = (status: ContactMailingStatus) => {
  switch (status) {
    case "subscribed_ovh":
      return css({
        backgroundColor: "rgba(16, 185, 129, 0.16)",
        borderColor: "rgba(16, 185, 129, 0.4)",
        color: "#6ee7b7",
      });
    case "pending_sync":
      return css({
        backgroundColor: "rgba(245, 158, 11, 0.16)",
        borderColor: "rgba(245, 158, 11, 0.45)",
        color: "#fcd34d",
      });
    case "unsubscribed":
      return css({
        backgroundColor: "rgba(239, 68, 68, 0.18)",
        borderColor: "rgba(239, 68, 68, 0.45)",
        color: "#fca5a5",
      });
    case "invalid_email":
      return css({
        backgroundColor: "rgba(234, 88, 12, 0.22)",
        borderColor: "rgba(249, 115, 22, 0.55)",
        color: "#fdba74",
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
  flex: "1 1 260px",
  maxWidth: "380px",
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
  gap: "0.65rem",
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

const warningBannerStyle = css({
  display: "flex",
  alignItems: "center",
  gap: "0.6rem",
  padding: "0.75rem 1rem",
  borderRadius: "10px",
  backgroundColor: "rgba(245, 158, 11, 0.12)",
  border: "1px solid rgba(245, 158, 11, 0.35)",
  color: "#fde68a",
  fontSize: "xs",
});

const importingRowStyle = css({
  display: "flex",
  alignItems: "center",
  gap: "0.5rem",
  color: "#e11d48",
  fontSize: "sm",
  fontWeight: "bold",
});

const importSummaryBoxStyle = css({
  display: "flex",
  flexDirection: "column",
  gap: "0.65rem",
  padding: "0.95rem 1.1rem",
  borderRadius: "12px",
  backgroundColor: "rgba(255, 255, 255, 0.03)",
  border: "1px solid rgba(255, 255, 255, 0.08)",
});

const blacklistedNoticeStyle = css({
  display: "flex",
  flexDirection: "column",
  gap: "0.45rem",
  padding: "0.7rem 0.85rem",
  borderRadius: "10px",
  backgroundColor: "rgba(245, 158, 11, 0.1)",
  border: "1px solid rgba(245, 158, 11, 0.35)",
  color: "#fde68a",
  fontSize: "xs",
});

const importErrorsNoticeStyle = css({
  display: "flex",
  flexDirection: "column",
  gap: "0.45rem",
  padding: "0.7rem 0.85rem",
  borderRadius: "10px",
  backgroundColor: "rgba(239, 68, 68, 0.1)",
  border: "1px solid rgba(239, 68, 68, 0.3)",
  color: "#fca5a5",
  fontSize: "xs",
});

const noticeHeaderStyle = css({
  display: "flex",
  flexWrap: "wrap",
  alignItems: "center",
  justifyContent: "space-between",
  gap: "0.5rem",
});

const toggleDetailButtonStyle = css({
  display: "inline-flex",
  alignItems: "center",
  gap: "0.3rem",
  background: "transparent",
  border: "none",
  color: "inherit",
  fontSize: "xs",
  fontWeight: "600",
  cursor: "pointer",
  textDecoration: "underline",
});

const detailListStyle = css({
  margin: 0,
  padding: "0.5rem 0.75rem",
  listStyle: "none",
  maxHeight: "150px",
  overflowY: "auto",
  borderRadius: "8px",
  backgroundColor: "rgba(0, 0, 0, 0.25)",
  display: "flex",
  flexDirection: "column",
  gap: "0.25rem",
});

const errorBannerStyle = css({
  color: "#fca5a5",
  fontSize: "sm",
  padding: "0.85rem 1rem",
  border: "1px solid rgba(239, 68, 68, 0.4)",
  backgroundColor: "rgba(239, 68, 68, 0.1)",
  borderRadius: "10px",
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

const fetchingStatusStyle = css({
  display: "inline-flex",
  alignItems: "center",
  gap: "0.4rem",
  color: "amcoeurPale",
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

const editButtonStyle = css({
  background: "transparent",
  border: "none",
  color: "rgba(255, 255, 255, 0.45)",
  cursor: "pointer",
  padding: "6px",
  borderRadius: "6px",
  transition: "all 0.2s",
  "&:hover": {
    color: "white",
    backgroundColor: "rgba(255, 255, 255, 0.1)",
  },
});

const unsubscribeButtonStyle = css({
  background: "transparent",
  border: "none",
  color: "rgba(251, 191, 36, 0.75)",
  cursor: "pointer",
  padding: "6px",
  borderRadius: "6px",
  transition: "all 0.2s",
  "&:hover": {
    color: "#fbbf24",
    backgroundColor: "rgba(245, 158, 11, 0.15)",
  },
  "&:disabled": {
    opacity: 0.4,
    cursor: "not-allowed",
  },
});

const removeButtonStyle = css({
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
});

const paginationWrapperStyle = css({
  display: "flex",
  justifyContent: "center",
  marginTop: "0.5rem",
});

export default ContactsDashboard;
