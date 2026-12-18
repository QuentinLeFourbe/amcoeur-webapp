import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router";

import { css } from "../../../styled-system/css";
import Button from "../../global/components/atoms/Button/Button";
import ErrorLabel from "../../global/components/atoms/ErrorLabel/ErrorLabel";
import Spinner from "../../global/components/atoms/Spinner/Spinner";
import Table, {
  TableSkeletonRows,
} from "../../global/components/atoms/Table/Table";
import FormCheckbox from "../../global/components/molecules/Form/FormCheckbox";
import Pagination from "../../global/components/molecules/Pagination/Pagination";
import { useGetAnswers } from "../hooks/useAnswers";

function AnswersDashboard() {
  const { t } = useTranslation();
  const [currentPage, setCurrentPage] = useState(1);
  const [showArchived, setShowArchived] = useState(false);
  const { formId } = useParams();
  const {
    data: { data: answersResult } = {},
    isPending,
    isFetching,
    isError,
  } = useGetAnswers(formId || "", {
    archived: showArchived || undefined,
    page: currentPage,
  });
  const answersData = answersResult?.data;
  const totalPages = answersResult?.totalPages || 1;
  const isInitialLoading = isPending && !answersResult;
  const filteredData = answersData?.filter(
    (answer) => showArchived === !!answer.archived,
  );

  return (
    <div
      className={css({
        display: "flex",
        flexFlow: "column nowrap",
        alignItems: "center",
        gap: "16px",
      })}
    >
      <Button className={css({ alignSelf: "start" })} to={`/formulaires`}>
        Retour
      </Button>
      <FormCheckbox
        checked={showArchived}
        onChange={(e) => setShowArchived(e.currentTarget.checked)}
      >
        Réponses archivés
      </FormCheckbox>
      {isError && <ErrorLabel>Erreur au chargement des questions</ErrorLabel>}
      {!isError && (
        <>
          {(isInitialLoading || isFetching) && (
            <div className={fetchingStatusStyle}>
              <Spinner size={15} color="amcoeurRose" inline />
              <span>
                {isInitialLoading
                  ? t("common.table.loading")
                  : t("common.table.updating")}
              </span>
            </div>
          )}
          <Table
            isLoading={isInitialLoading}
            isFetching={isFetching}
            loadingLabel={
              isInitialLoading
                ? t("common.table.loading")
                : t("common.table.updating")
            }
          >
            <thead>
              <tr>
                <th>Date de la réponse</th>
                <th>Note</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {isInitialLoading ? (
                <TableSkeletonRows columns={3} rows={5} />
              ) : (
                filteredData?.map((answer) => (
                  <tr key={answer._id}>
                    <td>
                      {new Date(answer.createdAt || "").toLocaleDateString()}
                    </td>
                    <td className={css({ width: "300px" })}>{answer.note}</td>
                    <td>
                      <div className={css({ display: "flex", gap: "16px" })}>
                        <Button
                          to={`/formulaires/reponses/${formId}/${answer._id}`}
                          color="info"
                        >
                          Détails
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </Table>
        </>
      )}
      <Pagination
        currentPage={currentPage}
        totalPages={totalPages}
        setPage={setCurrentPage}
      />
    </div>
  );
}

const fetchingStatusStyle = css({
  alignSelf: "flex-start",
  display: "inline-flex",
  alignItems: "center",
  gap: "0.4rem",
  fontSize: "xs",
  color: "amcoeurPale",
});

export default AnswersDashboard;
