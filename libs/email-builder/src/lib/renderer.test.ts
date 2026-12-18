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

  it("renders clickable zoom posters with hint, custom links, and rejects unsafe URLs", async () => {
    const html = await renderEmailHtml(
      {
        subject: "Liens et zoom",
        blocks: [
          {
            type: "image",
            layout: "single",
            images: [
              {
                url: "https://cdn.example.com/poster-zoom.jpg",
                displaySize: "full",
                clickAction: "zoom",
                showZoomHint: true,
                alt: "Affiche Loto",
              },
            ],
          },
          {
            type: "image",
            layout: "duo",
            images: [
              {
                url: "https://cdn.example.com/helloasso.jpg",
                clickAction: "link",
                linkUrl: "https://www.helloasso.com/associations/amcoeur",
              },
              {
                url: "https://cdn.example.com/unsafe.jpg",
                clickAction: "link",
                linkUrl: "javascript:alert(1)",
              },
            ],
          },
          {
            type: "image",
            layout: "single",
            images: [
              {
                url: "https://cdn.example.com/static.jpg",
                clickAction: "none",
                linkUrl: "https://should-not-render.example.com",
              },
            ],
          },
        ],
      },
      "https://api.amcoeur.org",
    );

    expect(html).toContain('href="https://cdn.example.com/poster-zoom.jpg"');
    expect(html).toContain("Cliquer sur l&#x27;affiche pour l&#x27;agrandir / l&#x27;imprimer");
    expect(html).toContain(
      'href="https://www.helloasso.com/associations/amcoeur"',
    );
    expect(html).not.toContain("javascript:alert(1)");
    expect(html).not.toContain("https://should-not-render.example.com");
  });
});
