import { EmailPayload, EmailRenderer } from "@amcoeur/email-builder";
import { useMemo } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { css } from "../../../styled-system/css";

interface EmailPreviewFrameProps {
  /** The email data structure to render */
  payload: EmailPayload;
  /** Base URL for assets resolution */
  baseUrl: string;
}

/**
 * Component that isolates the email rendering within an iframe using `srcDoc`.
 * Rendering static markup prevents invalid nested `<html>` hydration errors and
 * ensures the full document (accent bar, header, body, footer) renders reliably across browsers.
 */
export const EmailPreviewFrame = ({
  payload,
  baseUrl,
}: EmailPreviewFrameProps) => {
  const htmlDocument = useMemo(
    () =>
      `<!DOCTYPE html>${renderToStaticMarkup(
        <EmailRenderer payload={payload} baseUrl={baseUrl} />,
      )}`,
    [payload, baseUrl],
  );

  return (
    <iframe
      title="Email Preview"
      srcDoc={htmlDocument}
      className={css({
        width: "100%",
        height: "100%",
        border: "none",
        backgroundColor: "white",
      })}
    />
  );
};
