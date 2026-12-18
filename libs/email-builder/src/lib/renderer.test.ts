// @vitest-environment node
import { describe, expect, it } from "vitest";

import { renderEmailHtml, renderEmailText } from "./renderer";

describe("email-builder renderer", () => {
  it("renders HTML and plain text with HTTP logo URL and clean unsubscribe URL", async () => {
    const payload = {
      subject: "Newsletter Amcoeur",
      blocks: [
        { type: "title" as const, content: "Bonjour" },
        { type: "text" as const, markdown: "Bienvenue chez **Amcoeur**." },
      ],
    };

    const html = await renderEmailHtml(
      payload,
      "https://api.amcoeur.org",
      "https://amcoeur.org/unsubscribe",
      "contact@amcoeur.org",
    );
    const text = await renderEmailText(
      payload,
      undefined,
      "https://amcoeur.org/unsubscribe",
      "contact@amcoeur.org",
    );

    expect(html).toContain("https://api.amcoeur.org/assets/amcoeur_logo.jpg");
    expect(html).not.toContain("cid:logo_amcoeur");
    expect(html).toContain('href="https://amcoeur.org/unsubscribe"');
    expect(text).toContain("BONJOUR");
    expect(text).toContain("Bienvenue chez Amcoeur.");
    expect(text).toContain("https://amcoeur.org/unsubscribe");
  });
});
