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

  it("renders Outlook-safe full-width posters and height-clamped presets", async () => {
    const html = await renderEmailHtml(
      {
        subject: "Affiche Loto",
        blocks: [
          {
            type: "image",
            layout: "single",
            images: [
              {
                url: "https://cdn.example.com/loto-a4.jpg",
                displaySize: "full",
                alt: "Affiche Loto",
              },
            ],
          },
          {
            type: "image",
            layout: "duo",
            images: [
              {
                url: "https://cdn.example.com/medium.jpg",
                displaySize: "medium",
              },
              {
                url: "https://cdn.example.com/small.jpg",
                displaySize: "small",
              },
            ],
          },
          {
            type: "image",
            layout: "single",
            images: [
              {
                url: "https://cdn.example.com/custom.jpg",
                displaySize: "custom",
                maxHeight: 420,
              },
            ],
          },
          {
            type: "image",
            layout: "single",
            images: [
              {
                url: "https://cdn.example.com/legacy.jpg",
                maxHeight: 280,
              },
            ],
          },
        ],
      },
      "https://api.amcoeur.org",
    );

    expect(html).toContain('src="https://cdn.example.com/loto-a4.jpg"');
    expect(html).toContain('width="536"');
    expect(html).toMatch(/width:\s*100%/);
    expect(html).toContain("max-height:350px");
    expect(html).toContain("max-height:200px");
    expect(html).toContain("max-height:420px");
    expect(html).toContain("max-height:280px");
    // Full-width single image should not emit a height attribute or height:300
    expect(html).not.toContain('height="300"');
  });

  it("renders branded header, card framing, typography fallbacks, Markdown link styles, and upgraded footer", async () => {
    const payload = {
      subject: "Sauvetage d'hiver",
      blocks: [
        { type: "title" as const, content: "Un nouveau refuge" },
        {
          type: "text" as const,
          markdown:
            "# Actualités\n\n## Soutien\n\nDécouvrez [nos actions](https://amcoeur.org/don).",
        },
      ],
    };

    const html = await renderEmailHtml(
      payload,
      "https://api.amcoeur.org/",
      "https://amcoeur.org/unsubscribe",
      "contact@amcoeur.org",
    );

    expect(html).toContain('lang="fr"');
    expect(html).toContain("background-color:#E11D48;height:6px");
    expect(html).toContain("border-radius:12px");
    expect(html).toContain("https://api.amcoeur.org/assets/amcoeur_logo.jpg");
    expect(html).toContain('href="https://amcoeur.org/don"');
    expect(html).toContain("Faire un don");
    expect(html).toMatch(/Playfair Display.*Georgia.*Times New Roman/);
    expect(html).toMatch(/<a[^>]+href="https:\/\/amcoeur\.org\/don"[^>]+style="[^"]*color:#E11D48/i);
    expect(html).toContain("https://www.facebook.com/amcoeur.protection.animaux");
    expect(html).toContain("background-color:#FFFFFF");
    expect(html).not.toContain("background-color:#FAFAFA");
    expect(html).not.toContain("border:1px solid #F0F0F0");
    expect(html).not.toContain("border-radius:999px");
    expect(html).toContain("font-size:12px;line-height:20px;color:#666666");

    const cidHtml = await renderEmailHtml(payload, "");
    expect(cidHtml).toContain("cid:logo_amcoeur");

    const plainText = await renderEmailText(
      payload,
      "https://api.amcoeur.org",
      "https://amcoeur.org/unsubscribe",
      "contact@amcoeur.org",
    );
    expect(plainText).toContain("UN NOUVEAU REFUGE");
    expect(plainText).toContain("Faire un don");
    expect(plainText).toContain("Suivez-nous sur Facebook");
    expect(plainText).toContain("https://amcoeur.org/unsubscribe");
  });

  it("renders primary and secondary CTA button blocks safely in HTML and plain text", async () => {
    const payload = {
      subject: "Boutons CTA",
      blocks: [
        {
          type: "button" as const,
          label: "Faire un don",
          url: "https://amcoeur.org/don",
          variant: "primary" as const,
          align: "center" as const,
        },
        {
          type: "button" as const,
          label: "Voir les adoptions",
          url: "https://amcoeur.org/adoptions",
          variant: "secondary" as const,
          align: "left" as const,
        },
        {
          type: "button" as const,
          label: "Lien invalide",
          url: "javascript:alert(1)",
          variant: "primary" as const,
          align: "center" as const,
        },
      ],
    };

    const html = await renderEmailHtml(payload, "https://api.amcoeur.org");
    const text = await renderEmailText(payload, "https://api.amcoeur.org");

    expect(html).toContain('href="https://amcoeur.org/don"');
    expect(html).toContain("background-color:#E11D48");
    expect(html).toContain('href="https://amcoeur.org/adoptions"');
    expect(html).toContain("background-color:#FFFFFF");
    expect(html).toContain("text-align:left");
    expect(html).not.toContain("javascript:alert(1)");
    expect(text).toContain("Faire un don");
    expect(text).toContain("https://amcoeur.org/don");
    expect(text).toContain("https://amcoeur.org/adoptions");
  });

  it("renders dedicated preheader inside preview block without duplicating subject and falls back cleanly", async () => {
    const withPreheaderHtml = await renderEmailHtml(
      {
        subject: "Grand Loto de printemps",
        preheader: "Soutenez les protégés du refuge samedi soir !",
        blocks: [{ type: "title", content: "Participez au loto" }],
      },
      "https://api.amcoeur.org",
    );

    expect(withPreheaderHtml).toContain(
      "data-skip-in-text=\"true\">Soutenez les protégés du refuge samedi soir !",
    );
    // Subject should not be duplicated inside the hidden preview block when preheader is set
    expect(withPreheaderHtml).not.toContain(
      'data-skip-in-text="true">Grand Loto de printemps',
    );

    const fallbackHtml = await renderEmailHtml(
      {
        subject: "Bulletin mensuel",
        preheader: "   ",
        blocks: [{ type: "title", content: "Bonjour" }],
      },
      "https://api.amcoeur.org",
    );

    expect(fallbackHtml).toContain(
      'data-skip-in-text="true">Bulletin mensuel',
    );
  });

  it("keeps Roboto as the global default font while loading Playfair Display for headings only", async () => {
    const html = await renderEmailHtml(
      {
        subject: "Typographie",
        blocks: [{ type: "title", content: "Titre en Playfair" }],
      },
      "https://api.amcoeur.org",
    );

    expect(html).toContain("font-family: 'Playfair Display';");
    expect(html).not.toMatch(/\*\s*\{\s*font-family:\s*'Playfair Display'/i);
    expect(html).toMatch(/\*\s*\{\s*font-family:\s*'Roboto',\s*sans-serif;/i);
    expect(html).toMatch(
      /style="[^"]*font-family:&#x27;Playfair Display&#x27;, Georgia, &#x27;Times New Roman&#x27;, serif[^"]*"[^>]*>Titre en Playfair|style="[^"]*font-family:'Playfair Display', Georgia, 'Times New Roman', serif[^"]*"[^>]*>Titre en Playfair/,
    );
  });
});
