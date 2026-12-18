import { ComponentProps } from "react";

import { css, cx } from "../../../../../styled-system/css";

type TableProps = ComponentProps<"table"> & {
  /** Indique un rafraîchissement en arrière-plan (pagination, filtre, recherche) */
  isFetching?: boolean;
  /** Indique un chargement initial sans données */
  isLoading?: boolean;
  /** Libellé accessible annoncé pendant le chargement */
  loadingLabel?: string;
};

function Table({
  isFetching = false,
  isLoading = false,
  loadingLabel = "Chargement des données...",
  className,
  ...props
}: TableProps) {
  const isBusy = isLoading || isFetching;
  const showRefetchOverlay = isFetching && !isLoading;

  return (
    <div
      className={wrapperStyle}
      aria-busy={isBusy || undefined}
      data-fetching={showRefetchOverlay ? "true" : undefined}
      data-loading={isLoading ? "true" : undefined}
    >
      {isBusy && (
        <div
          className={progressBarTrackStyle}
          role="progressbar"
          aria-label={loadingLabel}
        >
          <div className={progressBarIndicatorStyle} />
        </div>
      )}
      <div className={scrollContainerStyle}>
        <table
          {...props}
          className={cx(
            tableStyle,
            showRefetchOverlay && fetchingTableStyle,
            className,
          )}
        />
      </div>
    </div>
  );
}

const DEFAULT_SKELETON_WIDTHS = ["75%", "60%", "85%", "50%", "68%", "45%"];

type TableSkeletonRowsProps = {
  columns: number;
  rows?: number;
  columnWidths?: string[];
};

/**
 * Lignes skeleton animées pour préserver la structure d'un tableau pendant son chargement initial.
 */
export function TableSkeletonRows({
  columns,
  rows = 5,
  columnWidths,
}: TableSkeletonRowsProps) {
  return (
    <>
      {Array.from({ length: rows }, (_, rowIndex) => (
        <tr
          key={`skeleton-row-${rowIndex}`}
          data-testid="table-skeleton-row"
          aria-hidden="true"
          className={skeletonRowStyle}
        >
          {Array.from({ length: columns }, (_, colIndex) => {
            const width =
              columnWidths?.[colIndex] ??
              DEFAULT_SKELETON_WIDTHS[
                (rowIndex + colIndex) % DEFAULT_SKELETON_WIDTHS.length
              ];
            return (
              <td key={`skeleton-cell-${rowIndex}-${colIndex}`}>
                <div className={skeletonBarStyle} style={{ width }} />
              </td>
            );
          })}
        </tr>
      ))}
    </>
  );
}

export default Table;

const wrapperStyle = css({
  position: "relative",
  width: "100%",
  backgroundColor: "rgba(255, 255, 255, 0.02)",
  borderRadius: "16px",
  overflow: "hidden",
  border: "1px solid",
  borderColor: "rgba(255, 255, 255, 0.05)",
});

const scrollContainerStyle = css({
  width: "100%",
  overflowX: "auto",
});

const progressBarTrackStyle = css({
  position: "absolute",
  top: 0,
  left: 0,
  right: 0,
  height: "3px",
  backgroundColor: "rgba(255, 255, 255, 0.12)",
  overflow: "hidden",
  zIndex: 2,
});

const progressBarIndicatorStyle = css({
  width: "40%",
  height: "100%",
  backgroundColor: "amcoeurPale",
  borderRadius: "full",
  animation: "tableProgress 1.1s ease-in-out infinite",
});

const tableStyle = css({
  width: "100%",
  borderCollapse: "collapse",

  "& thead": {
    backgroundColor: "amcoeurRose", // Le rose Amcoeur pour que ça ressorte fort
    borderBottom: "4px solid",
    borderColor: "rgba(0, 0, 0, 0.2)", // Petite ombre sous le header
  },

  "& th": {
    padding: "1.25rem 1.5rem",
    textAlign: "left",
    color: "white",
    fontSize: "sm",
    fontWeight: "900",
    textTransform: "uppercase",
    letterSpacing: "0.1em",
  },

  "& td": {
    padding: "1.25rem 1.5rem",
    textAlign: "left",
    color: "white",
    fontSize: "15px",
    borderBottom: "1px solid",
    borderColor: "rgba(255, 255, 255, 0.05)",
  },

  "& tr:last-child td": {
    borderBottom: "none",
  },

  "& tr:hover td": {
    backgroundColor: "rgba(255, 255, 255, 0.03)",
  },
});

const fetchingTableStyle = css({
  "& tbody": {
    opacity: 0.55,
    pointerEvents: "none",
    transition: "opacity 0.2s ease",
  },
});

const skeletonRowStyle = css({
  "&:hover td": {
    backgroundColor: "transparent!",
  },
});

const skeletonBarStyle = css({
  height: "14px",
  borderRadius: "6px",
  backgroundColor: "rgba(255, 255, 255, 0.12)",
  animation: "skeletonPulse 1.4s ease-in-out infinite",
});
