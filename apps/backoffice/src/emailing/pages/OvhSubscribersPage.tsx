import { FileDown, Mail } from "lucide-react";
import { useTranslation } from "react-i18next";

import { css } from "../../../styled-system/css";
import Button from "../../global/components/atoms/Button/Button";
import Card from "../../global/components/atoms/Card/Card";
import Spinner from "../../global/components/atoms/Spinner/Spinner";
import { exportOVHList } from "../api/contact";
import { useGetMailingListStats } from "../hooks/useContacts";

function OvhSubscribersPage() {
  const { t } = useTranslation();
  const { data: statsData, isPending } = useGetMailingListStats();

  const mailingListEmail = statsData?.ovh.name
    ? `${statsData.ovh.name}@amcoeur.org`
    : "amcoeur@amcoeur.org";

  return (
    <Card
      title={t("emailing.ovhPage.title")}
      description={
        isPending
          ? t("emailing.header.freshness.loading")
          : t("emailing.ovhPage.description", {
              count: statsData?.ovh.count ?? 0,
              list: mailingListEmail,
            })
      }
      icon={<Mail size={24} color="#e11d48" />}
      accentColor="amcoeurRose"
    >
      {isPending ? (
        <div className={css({ display: "flex", justifyContent: "center", padding: "2rem" })}>
          <Spinner color="amcoeurRose" />
        </div>
      ) : (
        <div className={css({ display: "flex", flexDirection: "column", gap: "1.25rem" })}>
          <p className={css({ fontSize: "sm", color: "rgba(255,255,255,0.65)", lineHeight: "relaxed" })}>
            {t("emailing.ovhPage.comingSoon")}
          </p>
          <div>
            <Button color="secondary" onClick={exportOVHList}>
              <FileDown size={18} className={css({ marginRight: "0.5rem" })} />
              {t("emailing.ovhPage.exportButton")}
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}

export default OvhSubscribersPage;
