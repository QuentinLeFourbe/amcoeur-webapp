import { css } from "../../../../../styled-system/css";
import Spinner from "../../atoms/Spinner/Spinner";

/**
 * Minimal loading screen displayed by React Router during initial session verification.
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
