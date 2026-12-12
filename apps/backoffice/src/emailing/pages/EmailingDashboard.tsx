import axios from "axios";
import { useEffect, useMemo, useState } from "react";

import { css } from "../../../styled-system/css";
import Modal from "../../global/components/molecules/Modal/Modal";
import { exportContacts, exportOVHList, exportUnsubscribes } from "../api/contact";
import { LocalContactsCard } from "../components/LocalContactsCard";
import { OvhMailingListCard } from "../components/OvhMailingListCard";
import { StatsGrid } from "../components/StatsGrid";
import {
  useGetMailingListStats,
  useImportContacts,
  useRefreshMailingList,
  useRemoveSubscriber,
  useSyncStatus,
  useSyncWithOVH,
} from "../hooks/useContacts";
import { isSyncDryRunResponse, isSyncStartResponse } from "../types";

const SYNC_JOB_KEY = "amcoeur_active_sync_job";

function EmailingDashboard() {
  const [searchQuery, setSearchQuery] = useState("");
  const [showSyncPreview, setShowSyncPreview] = useState(false);
  const [emailToRemove, setEmailToRemove] = useState<string | null>(null);
  const [isSyncModalOpen, setIsSyncModalOpen] = useState(false);

  // Suivi du job de synchronisation en arrière-plan
  const [activeJobId, setActiveJobId] = useState<string | null>(() =>
    localStorage.getItem(SYNC_JOB_KEY),
  );
  const {
    data: jobStatus,
    isError: isJobStatusError,
    error: jobStatusError,
  } = useSyncStatus(activeJobId);

  // Nettoie un jobId expiré (404 Redis TTL) du localStorage
  useEffect(() => {
    if (
      activeJobId &&
      isJobStatusError &&
      axios.isAxiosError(jobStatusError) &&
      jobStatusError.response?.status === 404
    ) {
      setActiveJobId(null);
      localStorage.removeItem(SYNC_JOB_KEY);
    }
  }, [activeJobId, isJobStatusError, jobStatusError]);

  // Queries & Mutations (TanStack Query v5 natif)
  const { data: statsData, isPending: isPendingStats } = useGetMailingListStats();
  const refreshMutation = useRefreshMailingList();
  const syncMutation = useSyncWithOVH();
  const removeMutation = useRemoveSubscriber();
  const importMutation = useImportContacts();

  // Handlers
  const handleRefresh = () => {
    refreshMutation.mutate();
  };

  const handleImport = (file: File) => {
    importMutation.mutate(file);
  };

  const handlePrepareSync = () => {
    syncMutation.mutate(true, {
      onSuccess: () => setShowSyncPreview(true),
    });
  };

  const handleCommitSync = () => {
    syncMutation.mutate(false, {
      onSuccess: (data) => {
        if (isSyncStartResponse(data)) {
          setActiveJobId(data.jobId);
          localStorage.setItem(SYNC_JOB_KEY, data.jobId);
          setIsSyncModalOpen(false);
        }
      },
      onError: (error) => {
        // Si une synchro est déjà active (409), on se rattache au job existant
        if (axios.isAxiosError(error) && error.response?.status === 409) {
          const responseData = error.response.data as { activeJobId?: string } | undefined;
          if (responseData?.activeJobId) {
            setActiveJobId(responseData.activeJobId);
            localStorage.setItem(SYNC_JOB_KEY, responseData.activeJobId);
            setIsSyncModalOpen(false);
          }
        }
      },
    });
  };

  const handleCancelSync = () => {
    setShowSyncPreview(false);
    syncMutation.reset();
  };

  const handleCloseSyncStatus = () => {
    setActiveJobId(null);
    localStorage.removeItem(SYNC_JOB_KEY);
    setShowSyncPreview(false);
    syncMutation.reset();
  };

  const handleRemove = () => {
    if (emailToRemove) {
      removeMutation.mutate(emailToRemove, {
        onSuccess: () => setEmailToRemove(null),
      });
    }
  };

  // Stats computed
  const stats = statsData || {
    ovh: { count: 0, emails: [] as string[], name: "" },
    db: { contactsCount: 0, unsubscribesCount: 0 },
  };

  const syncSummary = isSyncDryRunResponse(syncMutation.data)
    ? syncMutation.data.summary
    : undefined;

  const filteredEmails = useMemo(() => {
    if (!searchQuery) return [];
    return stats.ovh.emails.filter((email) =>
      email.toLowerCase().includes(searchQuery.toLowerCase()),
    );
  }, [searchQuery, stats.ovh.emails]);

  return (
    <div className={containerStyle}>
      <h1 className={titleStyle}>Emailing & Contacts</h1>

      <StatsGrid stats={stats} isLoading={isPendingStats} />

      <div className={mainGridStyle}>
        <LocalContactsCard
          importMutation={importMutation}
          syncMutation={syncMutation}
          onImport={handleImport}
          onExport={exportContacts}
          onPrepareSync={handlePrepareSync}
          onLaunchSync={() => setIsSyncModalOpen(true)}
          onCancelSync={handleCancelSync}
          onCloseSyncStatus={handleCloseSyncStatus}
          showSyncPreview={showSyncPreview}
          activeJobId={activeJobId}
          jobStatus={jobStatus || null}
        />

        <OvhMailingListCard
          refreshMutation={refreshMutation}
          removeMutation={removeMutation}
          emailToRemove={emailToRemove}
          onRefresh={handleRefresh}
          onExportOVH={exportOVHList}
          onExportUnsubscribes={exportUnsubscribes}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          filteredEmails={filteredEmails}
          onRemoveSubscriber={setEmailToRemove}
        />
      </div>

      {/* Modals */}
      <Modal
        isVisible={isSyncModalOpen}
        onClose={() => setIsSyncModalOpen(false)}
        title="Confirmation d'exportation"
        onConfirm={handleCommitSync}
        confirmText={syncMutation.isPending ? "Export en cours..." : "Lancer l'export"}
        isLoading={syncMutation.isPending}
        variant="success"
      >
        <div className={css({ display: "flex", flexDirection: "column", gap: "1rem" })}>
          <p>
            Voulez-vous vraiment exporter ces{" "}
            <strong>{syncSummary?.toAddCount || 0}</strong> nouveaux contacts vers la liste OVH ?
          </p>
          {(syncSummary?.toRemoveCount || 0) > 0 && (
            <p className={css({ color: "red.400", fontWeight: "bold" })}>
              Attention : {syncSummary?.toRemoveCount} abonnés désinscrits seront également retirés d'OVH.
            </p>
          )}
          <p className={css({ fontSize: "xs", fontStyle: "italic", color: "rgba(255,255,255,0.5)" })}>
            Cette action modifiera votre mailing list active chez OVH Cloud.
          </p>
        </div>
      </Modal>

      <Modal
        isVisible={!!emailToRemove}
        onClose={() => setEmailToRemove(null)}
        title="Supprimer un abonné"
        onConfirm={handleRemove}
        confirmText="Supprimer"
        isLoading={removeMutation.isPending}
        variant="danger"
      >
        <p>
          Voulez-vous vraiment supprimer <strong>{emailToRemove}</strong> de la liste de diffusion OVH ?
        </p>
        <p className={css({ marginTop: "0.5rem", fontSize: "xs", fontStyle: "italic" })}>
          L'abonné sera également marqué comme désinscrit dans votre base locale.
        </p>
      </Modal>
    </div>
  );
}

const containerStyle = css({
  display: "flex",
  flexDirection: "column",
  gap: "2.5rem",
});

const titleStyle = css({
  fontSize: "2xl",
  fontWeight: "bold",
  color: "white",
});

const mainGridStyle = css({
  display: "grid",
  gridTemplateColumns: "1fr",
  gap: "2rem",
  xl: {
    gridTemplateColumns: "1fr 1fr",
  },
});

export default EmailingDashboard;
