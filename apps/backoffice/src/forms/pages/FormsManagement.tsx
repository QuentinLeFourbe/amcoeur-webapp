import { FormSummary } from "@amcoeur/types";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { css } from "../../../styled-system/css";
import Button from "../../global/components/atoms/Button/Button";
import ErrorLabel from "../../global/components/atoms/ErrorLabel/ErrorLabel";
import Overlay from "../../global/components/atoms/Overlay/Overlay";
import Spinner from "../../global/components/atoms/Spinner/Spinner";
import Table, {
  TableSkeletonRows,
} from "../../global/components/atoms/Table/Table";
import Pagination from "../../global/components/molecules/Pagination/Pagination";
import {
  useDeleteForm,
  useDuplicateForm,
  useGetForms,
} from "../hooks/useFormsQueries";

function FormsManagement() {
  const { t } = useTranslation();
  const [currentPage, setCurrentPage] = useState(1);
  const {
    data: { data: formsResult } = {},
    isPending,
    isFetching,
    isError,
  } = useGetForms({ page: currentPage, limit: 10 });
  const {
    mutate: deleteForm,
    isPending: isDeleting,
    isError: isDeleteError,
    isSuccess: isDeleteSuccess,
  } = useDeleteForm({
    onSuccess: () => setFormToDelete(null),
  });
  const {
    mutate: duplicateForm,
    isPending: isDuplicating,
    isError: isDuplicateError,
    isSuccess: isDuplicateSuccess,
  } = useDuplicateForm();

  const formsData = formsResult?.data;
  const totalPages = formsResult?.totalPages || 1;
  const isInitialLoading = isPending && !formsResult;
  const isTableBusy = isFetching || isDeleting || isDuplicating;

  const [formToDelete, setFormToDelete] = useState<FormSummary | null>(null);
  return (
    <div
      className={css({
        display: "flex",
        flexFlow: "column nowrap",
        alignItems: "center",
        gap: "16px",
      })}
    >
      <div
        className={css({
          display: "flex",
          flexFlow: "column nowrap",
          alignItems: "center",
          gap: "16px",
          width: "100%",
        })}
      >
        {isDeleteError && (
          <ErrorLabel>
            Une erreur est survenue lors de la suppression du formulaire
          </ErrorLabel>
        )}
        {isDeleteSuccess && <p>Le formulaire a bien été supprimé</p>}
        {isDuplicateError && (
          <ErrorLabel>
            Une erreur est survenue lors de la duplication du formulaire
          </ErrorLabel>
        )}
        {isDuplicateSuccess && <p>Le formulaire a bien été dupliqué</p>}
        <div className={topBarStyle}>
          <Button to="/formulaires/creer">Créer</Button>
          {(isInitialLoading || isTableBusy) && (
            <span className={fetchingStatusStyle}>
              <Spinner size={15} color="amcoeurRose" inline />
              <span>
                {isInitialLoading
                  ? t("common.table.loading")
                  : t("common.table.updating")}
              </span>
            </span>
          )}
        </div>
        {isError && <ErrorLabel>Erreur au chargement des questions</ErrorLabel>}
        {!isError && (
          <Table
            isLoading={isInitialLoading}
            isFetching={isTableBusy}
            loadingLabel={
              isInitialLoading
                ? t("common.table.loading")
                : t("common.table.updating")
            }
          >
            <thead>
              <tr>
                <th>Nom</th>
                <th>Nombre de réponse</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {isInitialLoading ? (
                <TableSkeletonRows columns={3} rows={5} />
              ) : (
                formsData?.map((form) => (
                  <tr key={form._id}>
                    <td>{form.name}</td>
                    <td>{form.answersCount}</td>
                    <td>
                      <div className={css({ display: "flex", gap: "16px" })}>
                        <Button
                          to={`/formulaires/reponses/${form._id}`}
                          color="success"
                        >
                          Réponses
                        </Button>
                        <Button
                          to={`/formulaires/modifier/${form._id}`}
                          color="info"
                        >
                          Modifier
                        </Button>
                        <Button
                          onClick={() => duplicateForm(form._id || "")}
                          color="info"
                          disabled={isDuplicating}
                        >
                          Dupliquer
                        </Button>
                        <Button
                          onClick={() => setFormToDelete(form)}
                          color="danger"
                          disabled={isDeleting}
                        >
                          Supprimer
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </Table>
        )}
        <Pagination
          currentPage={currentPage}
          setPage={setCurrentPage}
          totalPages={totalPages}
        />
      </div>
      <Overlay isVisible={!!formToDelete} onClose={() => setFormToDelete(null)}>
        <p>
          Vous êtes sur le point de supprimer le formulaire {formToDelete?.name}
          , êtes vous sûr ?
        </p>
        <div className={css({ display: "flex", gap: "1rem" })}>
          <Button
            color="danger"
            isLoading={isDeleting}
            onClick={() => formToDelete?._id && deleteForm(formToDelete._id)}
          >
            Supprimer
          </Button>
          <Button
            color="secondary"
            disabled={isDeleting}
            onClick={() => setFormToDelete(null)}
          >
            Annuler
          </Button>
        </div>
      </Overlay>
    </div>
  );
}

const topBarStyle = css({
  width: "100%",
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  gap: "1rem",
});

const fetchingStatusStyle = css({
  display: "inline-flex",
  alignItems: "center",
  gap: "0.4rem",
  fontSize: "xs",
  color: "amcoeurPale",
});

export default FormsManagement;
