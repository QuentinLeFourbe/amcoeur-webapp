import { Loader2 } from "lucide-react";

import { css } from "../../../../../styled-system/css";

// Correspondance entre les tokens de couleur Panda du thème et leurs valeurs CSS valides pour SVG
const THEME_COLOR_TOKENS: Record<string, string> = {
  amcoeurRose: "#e11d48",
  amcoeurPale: "#fda4af",
  amcoeurDark: "#1e1e1e",
  amcoeurDeepRose: "#1a050a",
  white: "#ffffff",
};

export const resolveSpinnerColor = (color?: string): string => {
  if (!color) {
    return THEME_COLOR_TOKENS.amcoeurRose;
  }
  return THEME_COLOR_TOKENS[color] ?? color;
};

type SpinnerProps = {
  size?: number | string;
  color?: string;
  inline?: boolean;
  label?: string;
};

function Spinner({ size = 48, color, inline, label }: SpinnerProps) {
  const resolvedColor = resolveSpinnerColor(color);

  return (
    <div
      className={inline ? inlineContainerStyle : containerStyle}
      role={label ? "status" : undefined}
      aria-label={label}
    >
      <Loader2
        size={size}
        color={resolvedColor}
        className={spinnerStyle}
        aria-hidden="true"
      />
    </div>
  );
}

const inlineContainerStyle = css({
  display: "inline-flex",
  alignItems: "center",
});

const containerStyle = css({
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: "1rem",
});

const spinnerStyle = css({
  animation: "spin 1s linear infinite",
});

export default Spinner;
