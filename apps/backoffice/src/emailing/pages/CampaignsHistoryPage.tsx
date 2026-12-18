import { Copy } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";

import { css, cx } from "../../../styled-system/css";
import Button from "../../global/components/atoms/Button/Button";
import Spinner from "../../global/components/atoms/Spinner/Spinner";
import Table, {
  TableSkeletonRows,
} from "../../global/components/atoms/Table/Table";
import { useGetCampaigns } from "../hooks/useContacts";
import type { CampaignHistoryItem } from "../types";

const PAGE_SIZE = 10;

export interface ComposerLocationState {
  duplicateFrom?: CampaignHistoryItem;
}

/**
 * Lists sent and failed email campaigns (newest first) and allows duplicating one into the composer.
 */
function CampaignsHistoryPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const { data, isPending, isFetching, isError, refetch } = useGetCampaigns(
    page,
    PAGE_SIZE,
  );

  const handleDuplicate = (campaign: CampaignHistoryItem) => {
    const state: ComposerLocationState = { duplicateFrom: campaign };
    navigate("/emailing/composer", { state });
  };

  if (isError) {
    return (
      <div role="alert" className={errorStyle}>
        <p>{t("emailing.campaignsPage.loadError")}</p>
        <Button color="secondary" onClick={() => void refetch()}>
          {t("emailing.campaignsPage.retry")}
        </Button>
      </div>
    );
  }

  const campaigns = data?.data ?? [];
  const pagination = data?.pagination;

  return (
    <section className={sectionStyle}>
      <header className={headerRowStyle}>
        <div>
          <h2 className={titleStyle}>{t("emailing.campaignsPage.title")}</h2>
          {pagination && (
            <p className={descriptionStyle}>
              {t("emailing.campaignsPage.description", {
                count: pagination.total,
              })}
            </p>
          )}
        </div>
        {(isPending || isFetching) && (
          <span className={fetchingStatusStyle}>
            <Spinner size={15} color="amcoeurRose" inline />
            <span>
              {isPending ? t("common.table.loading") : t("common.table.updating")}
            </span>
          </span>
        )}
      </header>

      {!isPending && campaigns.length === 0 ? (
        <p className={descriptionStyle}>{t("emailing.campaignsPage.empty")}</p>
      ) : (
        <Table
          isLoading={isPending}
          isFetching={isFetching}
          loadingLabel={
            isPending ? t("common.table.loading") : t("common.table.updating")
          }
        >
          <thead>
            <tr>
              <th>{t("emailing.campaignsPage.columns.subject")}</th>
              <th>{t("emailing.campaignsPage.columns.status")}</th>
              <th>{t("emailing.campaignsPage.columns.recipient")}</th>
              <th>{t("emailing.campaignsPage.columns.sentAt")}</th>
              <th>{t("emailing.campaignsPage.columns.actions")}</th>
            </tr>
          </thead>
          <tbody>
            {isPending ? (
              <TableSkeletonRows columns={5} rows={5} />
            ) : (
              campaigns.map((campaign) => (
                <tr key={campaign._id}>
                  <td>{campaign.subject}</td>
                  <td>
                    <span
                      className={cx(
                        badgeStyle,
                        campaign.status === "sent"
                          ? sentBadgeStyle
                          : failedBadgeStyle,
                      )}
                      title={campaign.errorMessage}
                    >
                      {t(`emailing.campaignsPage.status.${campaign.status}`)}
                    </span>
                  </td>
                  <td>
                    <span className={cx(badgeStyle, targetBadgeStyle)}>
                      {campaign.isTest
                        ? t("emailing.campaignsPage.target.test")
                        : t("emailing.campaignsPage.target.broadcast")}
                    </span>{" "}
                    <span className={mutedStyle}>
                      {campaign.isTest
                        ? campaign.target
                        : typeof campaign.recipientCountSnapshot === "number"
                          ? t("emailing.campaignsPage.recipientsCount", {
                              count: campaign.recipientCountSnapshot,
                            })
                          : campaign.target}
                    </span>
                  </td>
                  <td>{new Date(campaign.sentAt).toLocaleString("fr-FR")}</td>
                  <td>
                    <Button
                      color="secondary"
                      onClick={() => handleDuplicate(campaign)}
                    >
                      <Copy
                        size={15}
                        className={css({ marginRight: "0.4rem" })}
                      />
                      {t("emailing.campaignsPage.duplicate")}
                    </Button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </Table>
      )}

      {!isPending && pagination && pagination.pages > 1 && (
        <div className={paginationStyle}>
          <Button
            color="secondary"
            disabled={pagination.page <= 1 || isFetching}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            {t("emailing.campaignsPage.pagination.previous")}
          </Button>
          <span className={mutedStyle}>
            {t("emailing.campaignsPage.pagination.page", {
              page: pagination.page,
              pages: pagination.pages,
            })}
          </span>
          <Button
            color="secondary"
            disabled={pagination.page >= pagination.pages || isFetching}
            onClick={() => setPage((p) => p + 1)}
          >
            {t("emailing.campaignsPage.pagination.next")}
          </Button>
        </div>
      )}
    </section>
  );
}

const sectionStyle = css({
  display: "flex",
  flexDirection: "column",
  gap: "1.25rem",
});
const headerRowStyle = css({
  display: "flex",
  flexWrap: "wrap",
  justifyContent: "space-between",
  alignItems: "center",
  gap: "0.75rem",
});
const titleStyle = css({ fontSize: "xl", fontWeight: "bold", color: "white" });
const descriptionStyle = css({
  fontSize: "sm",
  color: "rgba(255, 255, 255, 0.55)",
});
const mutedStyle = css({ fontSize: "xs", color: "rgba(255, 255, 255, 0.55)" });
const fetchingStatusStyle = css({
  display: "inline-flex",
  alignItems: "center",
  gap: "0.4rem",
  fontSize: "xs",
  color: "amcoeurPale",
});
const badgeStyle = css({
  display: "inline-block",
  padding: "0.1rem 0.6rem",
  borderRadius: "full",
  fontSize: "xs",
  fontWeight: "700",
  border: "1px solid transparent",
});
const sentBadgeStyle = css({
  backgroundColor: "rgba(16, 185, 129, 0.14)",
  borderColor: "rgba(16, 185, 129, 0.35)",
  color: "#6ee7b7",
});
const failedBadgeStyle = css({
  backgroundColor: "rgba(239, 68, 68, 0.2)",
  borderColor: "rgba(239, 68, 68, 0.5)",
  color: "#f87171",
});
const targetBadgeStyle = css({
  backgroundColor: "rgba(255, 255, 255, 0.06)",
  borderColor: "rgba(255, 255, 255, 0.14)",
  color: "rgba(255, 255, 255, 0.75)",
});
const paginationStyle = css({
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  gap: "1rem",
});
const errorStyle = css({
  display: "flex",
  flexDirection: "column",
  gap: "1rem",
  color: "#f87171",
});

export default CampaignsHistoryPage;
