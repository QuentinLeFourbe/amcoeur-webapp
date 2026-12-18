import * as React from 'react';
import { Section, Row, Column, Img, Link, Text } from '@react-email/components';
import {
  ImageBlock,
  ImageClickActionMode,
  ImageDisplaySizePreset,
} from '../types';

const SLOT_WIDTH_BY_LAYOUT: Record<ImageBlock['layout'], number> = {
  single: 536,
  duo: 260,
  trio: 170,
};

const PRESET_MAX_HEIGHTS: Record<'medium' | 'small', number> = {
  medium: 350,
  small: 200,
};

const DEFAULT_CUSTOM_MAX_HEIGHT = 300;

/**
 * Resolves the effective display size preset with backward compatibility for legacy
 * campaigns that only stored a numeric `maxHeight`.
 */
export const resolveImageDisplaySize = (
  displaySize: ImageDisplaySizePreset | undefined,
  maxHeight: number | undefined,
): ImageDisplaySizePreset => {
  if (displaySize) {
    return displaySize;
  }
  return typeof maxHeight === 'number' ? 'custom' : 'full';
};

const isSafeHttpUrl = (value: string | undefined): value is string => {
  if (!value) {
    return false;
  }
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

/**
 * Resolves the click target URL for an image block while rejecting unsafe schemes
 * (`javascript:`, `data:`) and browser-only `blob:` URLs.
 */
export const resolveImageHref = (
  url: string,
  clickAction?: ImageClickActionMode,
  linkUrl?: string,
): string | undefined => {
  if (clickAction === 'link') {
    return isSafeHttpUrl(linkUrl) ? linkUrl.trim() : undefined;
  }
  if (clickAction === 'zoom') {
    return isSafeHttpUrl(url) ? url.trim() : undefined;
  }
  return undefined;
};

/**
 * Properties for the SingleImage component.
 */
interface SingleImageProps {
  /** Parent block layout used to compute Outlook-safe image widths */
  layout: ImageBlock['layout'];
  /** The absolute URL or CID of the image */
  url: string;
  /** Accessibility text for the image */
  alt?: string;
  /** Display size preset controlling width vs height clamping */
  displaySize?: ImageDisplaySizePreset;
  /** Maximum display height in pixels when using custom size or legacy blocks */
  maxHeight?: number;
  /** Optional italicized label shown under the image */
  caption?: string;
  /** Optional click action mode (`none`, `zoom`, `link`) */
  clickAction?: ImageClickActionMode;
  /** Optional custom redirection URL used when `clickAction` is `link` */
  linkUrl?: string;
  /** Whether to show a zoom/print helper text below zoomable images */
  showZoomHint?: boolean;
}

/**
 * Renders an individual image with its optional caption, click link, and preset/height constraints.
 * Uses Outlook-safe HTML width attributes and omits explicit height attributes so
 * images never stretch or clip disproportionately across email clients.
 *
 * @param props - Image source, layout, display size, link action, and caption
 * @returns A styled container with the image and its caption
 */
const SingleImage = ({
  layout,
  url,
  alt,
  displaySize,
  maxHeight,
  caption,
  clickAction,
  linkUrl,
  showZoomHint,
}: SingleImageProps) => {
  const effectiveDisplaySize = resolveImageDisplaySize(displaySize, maxHeight);
  const slotWidth = SLOT_WIDTH_BY_LAYOUT[layout];
  const isFullWidth = effectiveDisplaySize === 'full';
  const resolvedHref = resolveImageHref(url, clickAction, linkUrl);
  const shouldRenderZoomHint =
    clickAction === 'zoom' && Boolean(showZoomHint) && Boolean(resolvedHref);

  const resolvedMaxHeight =
    effectiveDisplaySize === 'medium' || effectiveDisplaySize === 'small'
      ? PRESET_MAX_HEIGHTS[effectiveDisplaySize]
      : effectiveDisplaySize === 'custom'
        ? typeof maxHeight === 'number' && maxHeight > 0
          ? maxHeight
          : DEFAULT_CUSTOM_MAX_HEIGHT
        : undefined;

  const imageElement = url ? (
    isFullWidth ? (
      <Img
        src={url}
        alt={alt || ''}
        width={slotWidth}
        style={{
          display: 'block',
          width: '100%',
          maxWidth: '100%',
          height: 'auto',
        }}
      />
    ) : (
      <Img
        src={url}
        alt={alt || ''}
        style={{
          display: 'block',
          width: 'auto',
          maxWidth: '100%',
          height: 'auto',
          maxHeight: `${resolvedMaxHeight}px`,
          objectFit: 'contain' as const,
        }}
      />
    )
  ) : (
    <div style={placeholderStyle} />
  );

  const linkedImageElement =
    url && resolvedHref ? (
      <Link
        href={resolvedHref}
        target="_blank"
        rel="noopener noreferrer"
        style={linkWrapperStyle}
      >
        {imageElement}
      </Link>
    ) : (
      imageElement
    );

  return (
    <div style={{ marginBottom: '10px', width: '100%', textAlign: 'center' }}>
      <div
        style={
          isFullWidth
            ? {
                display: 'block',
                width: '100%',
                overflow: 'hidden',
                borderRadius: '8px',
                backgroundColor: '#f0f0f0',
              }
            : {
                display: 'inline-block',
                width: 'auto',
                maxWidth: '100%',
                overflow: 'hidden',
                borderRadius: '8px',
                backgroundColor: '#f0f0f0',
              }
        }
      >
        {linkedImageElement}
      </div>
      {caption && <Text style={captionStyle}>{caption}</Text>}
      {shouldRenderZoomHint && resolvedHref && (
        <Text style={zoomHintStyle}>
          <Link
            href={resolvedHref}
            target="_blank"
            rel="noopener noreferrer"
            style={zoomHintLinkStyle}
          >
            Cliquer sur l&apos;affiche pour l&apos;agrandir / l&apos;imprimer
          </Link>
        </Text>
      )}
    </div>
  );
};

/**
 * A layout-aware image block component.
 * Supports single, duo, and trio image grids. Each image is responsively contained.
 *
 * @param props - The image block data and layout configuration
 * @returns A Section component containing a grid of images
 */
export const BlockImage = ({ layout, images }: ImageBlock) => {
  return (
    <Section style={section}>
      <Row>
        {images.map((img, index) => (
          <Column key={index} style={{ padding: '0 4px', verticalAlign: 'top' }}>
            <SingleImage
              layout={layout}
              url={img.url}
              alt={img.alt}
              displaySize={img.displaySize}
              maxHeight={img.maxHeight}
              caption={img.caption}
              clickAction={img.clickAction}
              linkUrl={img.linkUrl}
              showZoomHint={img.showZoomHint}
            />
          </Column>
        ))}
      </Row>
    </Section>
  );
};

const section = {
  margin: '16px 0',
};

const placeholderStyle = {
  width: '100%',
  minHeight: '80px',
  backgroundColor: '#e5e7eb',
};

const captionStyle = {
  fontSize: '12px',
  color: '#666',
  fontStyle: 'italic',
  textAlign: 'center' as const,
  marginTop: '4px',
  fontFamily: 'Roboto, sans-serif',
};

const linkWrapperStyle = {
  display: 'block',
  textDecoration: 'none',
};

const zoomHintStyle = {
  fontSize: '11px',
  color: '#6b7280',
  textAlign: 'center' as const,
  marginTop: '4px',
  marginBottom: '0px',
  fontFamily: 'Roboto, sans-serif',
};

const zoomHintLinkStyle = {
  color: '#6b7280',
  textDecoration: 'underline',
};
