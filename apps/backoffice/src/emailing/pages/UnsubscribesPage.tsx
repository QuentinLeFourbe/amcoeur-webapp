import { FileDown, UserX } from "lucide-react";
import { useTranslation } from "react-i18next";

import { css } from "../../../styled-system/css";
import Button from "../../global/components/atoms/Button/Button";
import Card from "../../global/components/atoms/Card/Card";
import Spinner from "../../global/components/atoms/Spinner/Spinner";
import { exportUnsubscribes } from "../api/contact";
import { useGetMailingListStats } from "../hooks/useContacts";

function UnsubscribesPage() {
  const { t } = useTranslation();
  const { data: statsData, isPending } = useGetMailingListStats();

  return (
    <Card
      title={t("emailing.unsubscribesPage.title")}
      description={
        isPending
          ? t("emailing.header.freshness.loading")
          : t("emailing.unsubscribesPage.description", {
              count: statsData?.db.unsubscribesCount ?? 0,
            })
      }
      icon={<UserX size={24} color="#e11d48" />}
      accentColor="amcoeurRose"
    >
      {isPending ? (
        <div className={css({ display: "flex", justifyContent: "center", padding: "2rem" })}>
          <Spinner color="amcoeurRose" />
        </div>
      ) : (
        <div className={css({ display: "flex", flexDirection: "column", gap: "1.25rem" })}>
          <p className={css({ fontSize: "sm", color: "rgba(255,255,255,0.65)", lineHeight: "relaxed" })}>
            {t("emailing.unsubscribesPage.comingSoon")}
          </p>
          <div>
            <Button color="info" onClick={exportUnsubscribes}>
              <FileDown size={18} className={css({ marginRight: "0.5rem" })} />
              {t("emailing.unsubscribesPage.exportButton")}
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}

export default UnsubscribesPage;
