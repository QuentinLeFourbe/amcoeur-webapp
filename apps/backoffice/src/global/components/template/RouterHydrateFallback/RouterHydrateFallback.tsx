import { css } from "../../../../../styled-system/css";
import Spinner from "../../atoms/Spinner/Spinner";

/**
 * Écran d'attente minimal affiché par React Router pendant la vérification de session initiale.
 */
function RouterHydrateFallback() {
  return (
    <div className={fallbackContainerStyle} aria-busy="true">
      <Spinner color="amcoeurRose" />
    </div>
  );
}

const fallbackContainerStyle = css({
  width: "100vw",
  height: "100vh",
  backgroundColor: "amcoeurDark",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
});

export default RouterHydrateFallback;
