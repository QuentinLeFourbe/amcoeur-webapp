import { AdoptionFilter, AdoptionSortBy } from "@amcoeur/types";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useDebounceValue } from "usehooks-ts";

import { css } from "../../../styled-system/css";
import Button from "../../global/components/atoms/Button/Button";
import Spinner from "../../global/components/atoms/Spinner/Spinner";
import Table, {
  TableSkeletonRows,
} from "../../global/components/atoms/Table/Table";
import Pagination from "../../global/components/molecules/Pagination/Pagination";
import AdoptionFilterBar from "../components/AdoptionFilterBar";
import { useGetAdoptions } from "../hooks/useAdoptions";

function AdoptionsDashboard() {
  const [currentPage, setCurrentPage] = useState(1);
  const { t } = useTranslation();
  const [filter, setFilter] = useState<AdoptionFilter>({});
  const [debounceFilter, setDebounceFilter] = useDebounceValue(filter, 500);

  const [sortBy, setSort] = useState<AdoptionSortBy | undefined>();
  const [sortOrder, setSortOrder] = useState<"desc" | undefined>();
  const {
    data: { data: adoptionsData } = {},
    isPending,
    isFetching,
    isError,
  } = useGetAdoptions({
    page: currentPage,
    limit: 20,
    filter: debounceFilter,
    sortBy,
    sortOrder,
  });

  const totalPages = adoptionsData?.totalPages || 1;
  const isInitialLoading = isPending && !adoptionsData;

  const handleSortBy = (attribute: AdoptionSortBy) => {
    if (attribute === sortBy && sortOrder !== "desc") setSortOrder("desc");
    else if (sortOrder !== undefined) setSortOrder(undefined);
    setSort(attribute);
  };

  const onFilterChange = (newFilter: AdoptionFilter) => {
    setFilter(newFilter);
    setDebounceFilter(newFilter);
  };

  return (
    <div className={container}>
      <Button to="/adoptions/creer">Crée une adoption</Button>
      <AdoptionFilterBar filter={filter} onFilterChange={onFilterChange} />
      {isError && (
        <p>Une erreur est survenue lors de la récupération des adoptions</p>
      )}
      {!isError && (
        <>
          <div className={metaRowStyle}>
            <span>
              {isInitialLoading
                ? t("common.table.loading")
                : `${adoptionsData?.totalItems ?? 0} résultats`}
            </span>
            {(isInitialLoading || isFetching) && (
              <span className={fetchingStatusStyle}>
                <Spinner size={15} color="amcoeurRose" inline />
                {!isInitialLoading && <span>{t("common.table.updating")}</span>}
              </span>
            )}
          </div>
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
                <th>
                  <button
                    className={headerButtonStyle}
                    onClick={() => handleSortBy("name")}
                  >
                    Nom
                  </button>
                </th>
                <th>
                  <button
                    className={headerButtonStyle}
                    onClick={() => handleSortBy("species")}
                  >
                    Espece
                  </button>
                </th>
                <th>
                  <button
                    className={headerButtonStyle}
                    onClick={() => handleSortBy("race")}
                  >
                    Race
                  </button>
                </th>
                <th>
                  <button
                    className={headerButtonStyle}
                    onClick={() => handleSortBy("gender")}
                  >
                    Sexe
                  </button>
                </th>
                <th>
                  <button
                    className={headerButtonStyle}
                    onClick={() => handleSortBy("visible")}
                  >
                    Visible
                  </button>
                </th>
                <th>
                  <button
                    className={headerButtonStyle}
                    onClick={() => handleSortBy("emergency")}
                  >
                    Urgence
                  </button>
                </th>
                <th>
                  <button
                    className={headerButtonStyle}
                    onClick={() => handleSortBy("adopted")}
                  >
                    Adopté
                  </button>
                </th>
                <th>
                  <button
                    className={headerButtonStyle}
                    onClick={() => handleSortBy("createdAt")}
                  >
                    Date de création
                  </button>
                </th>
                <th>
                  <button
                    className={headerButtonStyle}
                    onClick={() => handleSortBy("updatedAt")}
                  >
                    Dernière modification
                  </button>
                </th>
                <th colSpan={1}></th>
              </tr>
            </thead>
            <tbody>
              {isInitialLoading ? (
                <TableSkeletonRows columns={10} rows={6} />
              ) : (
                adoptionsData?.data.map((adoption) => (
                  <tr key={adoption._id}>
                    <td>{adoption.name}</td>
                    <td>{t(`adoptions.${adoption.species}`)}</td>
                    <td>{adoption.race}</td>
                    <td>{t(`adoptions.${adoption.gender}`)}</td>
                    <td>{adoption.visible ? "Oui" : "Non"}</td>
                    <td>{adoption.emergency ? "Oui" : "Non"}</td>
                    <td>{adoption.adopted ? "Oui" : "Non"}</td>
                    <td>
                      {new Date(adoption.createdAt).toLocaleDateString("fr-FR")}
                    </td>
                    <td>
                      {new Date(adoption.updatedAt).toLocaleDateString("fr-FR")}
                    </td>
                    <td>
                      <Button color="info" to={`/adoptions/${adoption._id}`}>
                        Afficher
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </Table>
        </>
      )}
      <Pagination
        setPage={setCurrentPage}
        currentPage={currentPage}
        totalPages={totalPages}
      />
    </div>
  );
}

const metaRowStyle = css({
  alignSelf: "flex-start",
  display: "flex",
  alignItems: "center",
  gap: "0.75rem",
  color: "amcoeurPale",
  fontSize: "sm",
});

const fetchingStatusStyle = css({
  display: "inline-flex",
  alignItems: "center",
  gap: "0.4rem",
  fontSize: "xs",
  color: "amcoeurPale",
});

const headerButtonStyle = css({
  cursor: "pointer",
  background: "transparent",
  border: "none",
  color: "white",
  fontWeight: "inherit",
  fontSize: "inherit",
  textTransform: "inherit",
  letterSpacing: "inherit",
  padding: 0,
  textAlign: "left",
  width: "100%",
  outline: "none",
  "&:hover": {
    opacity: 0.8,
  },
});

const container = css({
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  gap: "2rem",
});

export default AdoptionsDashboard;
