import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { EmailPreviewFrame } from "../EmailPreviewFrame";

describe("EmailPreviewFrame", () => {
  it("renders complete HTML document with branded header inside iframe srcDoc", () => {
    render(
      <EmailPreviewFrame
        baseUrl="https://api.amcoeur.org"
        payload={{
          subject: "Newsletter Test",
          blocks: [
            { type: "title", content: "Bonjour les amis" },
            { type: "text", markdown: "Contenu de test" },
          ],
        }}
      />,
    );

    const iframe = screen.getByTitle("Email Preview");
    const srcDoc = iframe.getAttribute("srcdoc") ?? "";

    expect(srcDoc).toContain("<!DOCTYPE html>");
    expect(srcDoc).toContain('lang="fr"');
    expect(srcDoc).toContain("#FFF5F7");
    expect(srcDoc).toContain("#E11D48");
    expect(srcDoc).toContain("Amcoeur");
    expect(srcDoc).toContain("Protection animale");
    expect(srcDoc).toContain("Faire un don");
    expect(srcDoc).toContain("https://api.amcoeur.org/assets/amcoeur_logo.jpg");
    expect(srcDoc).toContain("Bonjour les amis");
  });
});
