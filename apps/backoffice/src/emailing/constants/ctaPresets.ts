export type CtaPresetId =
  | "donate"
  | "adoptions"
  | "foster"
  | "volunteer"
  | "contact"
  | "website";

export interface CtaPreset {
  id: CtaPresetId;
  labelKey: string;
  url: string;
}

export const CTA_CUSTOM_PRESET_ID = "custom" as const;

export const CTA_BUTTON_PRESETS: readonly CtaPreset[] = [
  {
    id: "donate",
    labelKey: "emailing.composer.buttonBlock.presets.donate",
    url: "https://amcoeur.org/don",
  },
  {
    id: "adoptions",
    labelKey: "emailing.composer.buttonBlock.presets.adoptions",
    url: "https://amcoeur.org/adoptions",
  },
  {
    id: "foster",
    labelKey: "emailing.composer.buttonBlock.presets.foster",
    url: "https://amcoeur.org/famille-accueil",
  },
  {
    id: "volunteer",
    labelKey: "emailing.composer.buttonBlock.presets.volunteer",
    url: "https://amcoeur.org/devenir-benevole",
  },
  {
    id: "contact",
    labelKey: "emailing.composer.buttonBlock.presets.contact",
    url: "https://amcoeur.org/contact",
  },
  {
    id: "website",
    labelKey: "emailing.composer.buttonBlock.presets.website",
    url: "https://amcoeur.org",
  },
] as const;

const normalizeCtaUrl = (url: string): string =>
  url.trim().replace(/\/+$/, "");

/**
 * Finds the matching preset ID for a stored CTA URL, or `'custom'` if none matches.
 */
export const resolveCtaPresetId = (
  url: string | undefined,
): CtaPresetId | typeof CTA_CUSTOM_PRESET_ID => {
  if (!url) {
    return CTA_CUSTOM_PRESET_ID;
  }
  const normalizedUrl = normalizeCtaUrl(url);
  const match = CTA_BUTTON_PRESETS.find(
    (preset) => normalizeCtaUrl(preset.url) === normalizedUrl,
  );
  return match ? match.id : CTA_CUSTOM_PRESET_ID;
};
