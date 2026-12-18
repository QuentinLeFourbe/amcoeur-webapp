import { PageDataClient } from "@amcoeur/types";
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
import { useDeletePage, useGetPages } from "../hooks/pagesQueries";

function ManagePages() {
  const { t } = useTranslation();
  const [currentPage, setCurrentPage] = useState(1);
  const {
    data: { data: pagesResult } = {},
    isPending,
    isFetching,
    isError,
  } = useGetPages({ page: currentPage, limit: 10 });
  const [pageToDelete, setPageToDelete] = useState<PageDataClient | null>(null);
  const pagesData = pagesResult?.data;

  const {
    mutate: deletePage,
    isPending: isDeleting,
    isError: isDeleteError,
    isSuccess: isDeleteSuccess,
  } = useDeletePage();

  const totalPages = pagesResult?.totalPages || 1;
  const isInitialLoading = isPending && !pagesResult;
  const isTableBusy = isFetching || isDeleting;

  return (
    <div className={container}>
      <div className={css({ display: "flex", gap: "12px" })}>
        <Button color="primary" to="/pages/creer">
          Créer une page
        </Button>
        <Button to="/pages/page-accueil">
          Modifier la page d&apos;accueil
        </Button>
      </div>
      {isDeleteError && (
        <ErrorLabel>
          Une erreur est survenue lors de la suppression de la page
        </ErrorLabel>
      )}
      {isDeleteSuccess && <p>La page a bien été supprimée</p>}
      {(isInitialLoading || isTableBusy) && (
        <div className={fetchingStatusStyle}>
          <Spinner size={15} color="amcoeurRose" inline />
          <span>
            {isInitialLoading
              ? t("common.table.loading")
              : t("common.table.updating")}
          </span>
        </div>
      )}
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
              <th>Titre</th>
              <th>Chemin d&apos;accès</th>
              <th colSpan={2}></th>
            </tr>
          </thead>
          <tbody>
            {isInitialLoading ? (
              <TableSkeletonRows columns={4} rows={5} />
            ) : (
              pagesData?.map((page) => {
                if (page.route === "accueil") {
                  return null;
                }
                return (
                  <tr key={page._id?.toString()}>
                    <td>{page.name}</td>
                    <td>/{page.route}</td>
                    <td>
                      <Button to={`/pages/${page._id}`}>Afficher</Button>
                    </td>
                    <td>
                      <Button
                        onClick={() => setPageToDelete(page)}
                        color="danger"
                        disabled={isDeleting}
                      >
                        Supprimer
                      </Button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </Table>
      )}
      {isError && (
        <ErrorLabel>
          Une erreur est survenue lors du chargement des données
        </ErrorLabel>
      )}
      <Pagination
        setPage={setCurrentPage}
        currentPage={currentPage}
        totalPages={totalPages}
      />

      <Overlay isVisible={!!pageToDelete} onClose={() => setPageToDelete(null)}>
        <p>
          Vous êtes sur le point de supprimer la page {pageToDelete?.name}, êtes
          vous sûr ?
        </p>
        <div className={css({ display: "flex", gap: "1rem" })}>
          <Button
            color="danger"
            isLoading={isDeleting}
            onClick={() =>
              pageToDelete?._id &&
              deletePage(pageToDelete._id, {
                onSuccess: () => setPageToDelete(null),
              })
            }
          >
            Supprimer
          </Button>
          <Button
            color="secondary"
            disabled={isDeleting}
            onClick={() => setPageToDelete(null)}
          >
            Annuler
          </Button>
        </div>
      </Overlay>
    </div>
  );
}

export default ManagePages;

const container = css({
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  gap: "2rem",
});

const fetchingStatusStyle = css({
  alignSelf: "flex-start",
  display: "inline-flex",
  alignItems: "center",
  gap: "0.4rem",
  fontSize: "xs",
  color: "amcoeurPale",
});
