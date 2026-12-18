import * as React from 'react';
import { Button, Section } from '@react-email/components';
import { ButtonBlock } from '../types';

/**
 * Resolves a safe HTTP(S) destination URL for CTA buttons while rejecting
 * unsafe protocols such as `javascript:`, `data:`, or `blob:`.
 */
export const resolveSafeButtonUrl = (value: string | undefined): string | undefined => {
  if (!value) {
    return undefined;
  }
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
      ? value.trim()
      : undefined;
  } catch {
    return undefined;
  }
};

/**
 * A Call-To-Action button block component.
 * Renders an Outlook/Gmail-friendly button with brand colors and comfortable mobile tap padding.
 *
 * @param props - Button label, URL, style variant, and alignment
 * @returns A styled Section containing the CTA button
 */
export const BlockButton = ({
  label,
  url,
  variant = 'primary',
  align = 'center',
}: ButtonBlock) => {
  const safeUrl = resolveSafeButtonUrl(url);
  const buttonStyle = variant === 'secondary' ? secondaryButtonStyle : primaryButtonStyle;
  const displayLabel = label.trim() || 'Découvrir';

  return (
    <Section
      style={{
        margin: '20px 0',
        textAlign: align === 'left' ? ('left' as const) : ('center' as const),
      }}
    >
      {safeUrl ? (
        <Button
          href={safeUrl}
          target="_blank"
          rel="noopener noreferrer"
          style={buttonStyle}
        >
          {displayLabel}
        </Button>
      ) : (
        <span style={buttonStyle}>{displayLabel}</span>
      )}
    </Section>
  );
};

const baseButtonStyle = {
  display: 'inline-block',
  padding: '13px 26px',
  borderRadius: '8px',
  fontSize: '15px',
  fontWeight: '700',
  lineHeight: '20px',
  textDecoration: 'none',
  fontFamily: 'Roboto, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
};

const primaryButtonStyle = {
  ...baseButtonStyle,
  backgroundColor: '#E11D48',
  color: '#FFFFFF',
  border: '2px solid #E11D48',
};

const secondaryButtonStyle = {
  ...baseButtonStyle,
  backgroundColor: '#FFFFFF',
  color: '#E11D48',
  border: '2px solid #E11D48',
};
