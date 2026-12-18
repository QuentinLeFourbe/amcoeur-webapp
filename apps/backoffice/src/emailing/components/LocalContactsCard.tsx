import { UseMutationResult } from "@tanstack/react-query";
import axios from "axios";
import { FileDown, FileUp, UploadCloud, Users2 } from "lucide-react";
import { useRef } from "react";

import { css } from "../../../styled-system/css";
import Button from "../../global/components/atoms/Button/Button";
import Card from "../../global/components/atoms/Card/Card";
import Spinner from "../../global/components/atoms/Spinner/Spinner";
import { SyncMutationVariables } from "../hooks/useContacts";
import {
  ContactImportResponse,
  isSyncDryRunResponse,
  SyncJobStatus,
  SyncOptions,
  SyncPreviewBuckets,
  SyncResponse,
  SyncSummary,
} from "../types";
import { SyncPreview } from "./SyncPreview";
import { SyncProgress } from "./SyncProgress";

type LocalContactsCardProps = {
  importMutation: UseMutationResult<ContactImportResponse, Error, File>;
  syncMutation: UseMutationResult<SyncResponse, Error, SyncMutationVariables>;
  syncOptions: SyncOptions;
  onChangeSyncOptions: (next: SyncOptions) => void;
  onImport: (file: File) => void;
  onExport: () => void;
  onPrepareSync: () => void;
  onLaunchSync: () => void;
  onCancelSync: () => void;
  onCloseSyncStatus: () => void;
  showSyncPreview: boolean;
  activeJobId: string | null;
  jobStatus: SyncJobStatus | null;
};

const getErrorMessage = (error: Error | null, fallback: string): string => {
  if (axios.isAxiosError(error) && typeof error.response?.data === "string") {
    return error.response.data;
  }
  return error?.message || fallback;
};

export const LocalContactsCard = ({
  importMutation,
  syncMutation,
  syncOptions,
  onChangeSyncOptions,
  onImport,
  onExport,
  onPrepareSync,
  onLaunchSync,
  onCancelSync,
  onCloseSyncStatus,
  showSyncPreview,
  activeJobId,
  jobStatus,
}: LocalContactsCardProps) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      onImport(file);
    }
    // Reset input so re-importing the same file triggers onChange
    event.target.value = "";
  };

  const syncSummary: SyncSummary = isSyncDryRunResponse(syncMutation.data)
    ? syncMutation.data.summary
    : {
        toAddCount: 0,
        toRemoveCount: 0,
        ovhOnlyCount: 0,
        ignoredUnsubscribedCount: 0,
        invalidLocalContactsCount: 0,
        alreadyInOvhCount: 0,
      };

  const syncBuckets: SyncPreviewBuckets = isSyncDryRunResponse(syncMutation.data)
    ? syncMutation.data.buckets
    : {
        toAdd: [],
        unsubscribedToRemove: [],
        ovhOnly: [],
        ignoredUnsubscribed: [],
        invalidLocalContacts: [],
      };

  return (
    <Card
      title="Base de Contacts Locale"
      description="Gérez votre base de données centrale et exportez-la vers OVH."
      icon={<Users2 size={24} color="#e11d48" />}
    >
      <div className={actionsListStyle}>
        <div className={actionItemStyle}>
          <div className={actionInfoStyle}>
            <strong>Consulter la base</strong>
            <span>Visualisez, modifiez ou supprimez vos contacts locaux.</span>
          </div>
          <Button color="primary" to="/emailing/contacts" className={css({ flexShrink: 0 })}>
            Voir les contacts
          </Button>
        </div>

        <div className={actionItemStyle}>
          <div className={actionInfoStyle}>
            <strong>Importer des contacts</strong>
            <span>Ajoutez des contacts via un fichier CSV ou Excel.</span>
          </div>
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileChange}
            accept=".csv, .xlsx, .xls"
            style={{ display: "none" }}
          />
          <Button
            color="secondary"
            onClick={() => fileInputRef.current?.click()}
            disabled={importMutation.isPending}
          >
            <FileUp size={18} className={css({ marginRight: "0.5rem" })} />
            {importMutation.isPending ? "Import..." : "Importer"}
          </Button>
        </div>

        <div className={actionItemStyle}>
          <div className={actionInfoStyle}>
            <strong>Exporter la base</strong>
            <span>Téléchargez vos contacts locaux au format CSV.</span>
          </div>
          <Button color="secondary" onClick={onExport}>
            <FileDown size={18} className={css({ marginRight: "0.5rem" })} />
            Exporter
          </Button>
        </div>
      </div>

      {importMutation.isPending && (
        <div className={css({ marginTop: "1rem", display: "flex", alignItems: "center", gap: "0.5rem" })}>
          <Spinner size={20} color="#e11d48" inline />
          <span className={css({ fontSize: "sm", color: "amcoeurRose" })}>
            Importation en cours...
          </span>
        </div>
      )}

      {!importMutation.isPending && importMutation.isSuccess && importMutation.data && (
        <div className={css({ marginTop: "1rem" })}>
          <div className={css({ color: "green.400", fontSize: "sm", fontWeight: "bold" })}>
            Import réussi : {importMutation.data.summary.imported} nouveaux,{" "}
            {importMutation.data.summary.updated} mis à jour.
          </div>
          {importMutation.data.summary.errors > 0 && (
            <div className={css({ color: "orange.400", fontSize: "xs", marginTop: "0.5rem" })}>
              {importMutation.data.summary.errors} ligne(s) ignorée(s) :
              <ul
                className={css({
                  maxHeight: "150px",
                  overflowY: "auto",
                  border: "1px solid",
                  borderColor: "white/10",
                  padding: "0.5rem",
                  borderRadius: "sm",
                  marginTop: "0.25rem",
                })}
              >
                {importMutation.data.summary.details.map((detail, index) => (
                  <li key={index}>
                    {detail.row ? `Ligne ${detail.row}: ` : ""}
                    {detail.email ? `${detail.email} - ` : ""}
                    {detail.error}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {!importMutation.isPending && importMutation.isError && (
        <div className={css({ color: "red.400", marginTop: "1rem", fontSize: "sm" })}>
          Erreur : {getErrorMessage(importMutation.error, "Impossible d'importer le fichier")}
        </div>
      )}

      {/* Export to OVH Sub-section */}
      <div className={subSectionStyle}>
        <h3 className={subSectionTitleStyle}>Exportation vers OVH</h3>
        <p className={cardDescStyle}>
          Transférez vos contacts locaux vers la mailing list OVH.
        </p>

        {!activeJobId ? (
          <>
            {!showSyncPreview ? (
              <Button
                color="success"
                onClick={onPrepareSync}
                disabled={syncMutation.isPending || importMutation.isPending}
                bold
                className={css({ width: "100%", marginTop: "1rem" })}
              >
                <UploadCloud size={18} className={css({ marginRight: "0.5rem" })} />
                1. Préparer l'export vers OVH
              </Button>
            ) : (
              <SyncPreview
                summary={syncSummary}
                buckets={syncBuckets}
                options={syncOptions}
                onChangeOptions={onChangeSyncOptions}
                onLaunch={onLaunchSync}
                onCancel={onCancelSync}
                isLoading={syncMutation.isPending}
              />
            )}
          </>
        ) : (
          <SyncProgress jobStatus={jobStatus} onClose={onCloseSyncStatus} />
        )}

        {syncMutation.isPending && !activeJobId && (
          <div className={css({ marginTop: "1rem", display: "flex", alignItems: "center", gap: "0.5rem" })}>
            <Spinner size={20} color="#e11d48" inline />
            <span className={css({ fontSize: "sm", color: "amcoeurRose" })}>
              Traitement en cours...
            </span>
          </div>
        )}

        {!syncMutation.isPending && syncMutation.isError && !activeJobId && (
          <div className={css({ color: "red.400", marginTop: "1rem", fontSize: "xs" })}>
            Erreur : {getErrorMessage(syncMutation.error, "Erreur lors de la synchronisation")}
          </div>
        )}
      </div>
    </Card>
  );
};

const cardDescStyle = css({
  color: "rgba(255,255,255,0.4)",
  fontSize: "sm",
  lineHeight: "relaxed",
});

const actionsListStyle = css({
  display: "flex",
  flexDirection: "column",
  gap: "1rem",
});

const actionItemStyle = css({
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  padding: "1rem",
  backgroundColor: "rgba(255,255,255,0.03)",
  borderRadius: "12px",
  gap: "1.5rem",
  transition: "background 0.2s",
  "&:hover": {
    backgroundColor: "rgba(255,255,255,0.05)",
  },
});

const actionInfoStyle = css({
  display: "flex",
  flexDirection: "column",
  gap: "0.15rem",
  "& strong": {
    fontSize: "sm",
    color: "white",
  },
  "& span": {
    fontSize: "xs",
    color: "rgba(255,255,255,0.3)",
  },
});

const subSectionStyle = css({
  marginTop: "1rem",
  paddingTop: "1.5rem",
  borderTop: "1px solid rgba(255,255,255,0.05)",
});

const subSectionTitleStyle = css({
  fontSize: "md",
  fontWeight: "bold",
  color: "white",
  marginBottom: "0.5rem",
});
