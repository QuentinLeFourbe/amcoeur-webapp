import * as React from 'react';
import { Section, Row, Column, Img, Text } from '@react-email/components';
import { ImageBlock, ImageDisplaySizePreset } from '../types';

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
}

/**
 * Renders an individual image with its optional caption and preset/height constraints.
 * Uses Outlook-safe HTML width attributes and omits explicit height attributes so
 * images never stretch or clip disproportionately across email clients.
 *
 * @param props - Image source, layout, display size, and caption
 * @returns A styled container with the image and its caption
 */
const SingleImage = ({
  layout,
  url,
  alt,
  displaySize,
  maxHeight,
  caption,
}: SingleImageProps) => {
  const effectiveDisplaySize = resolveImageDisplaySize(displaySize, maxHeight);
  const slotWidth = SLOT_WIDTH_BY_LAYOUT[layout];
  const isFullWidth = effectiveDisplaySize === 'full';

  const resolvedMaxHeight =
    effectiveDisplaySize === 'medium' || effectiveDisplaySize === 'small'
      ? PRESET_MAX_HEIGHTS[effectiveDisplaySize]
      : effectiveDisplaySize === 'custom'
        ? typeof maxHeight === 'number' && maxHeight > 0
          ? maxHeight
          : DEFAULT_CUSTOM_MAX_HEIGHT
        : undefined;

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
        {url ? (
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
        )}
      </div>
      {caption && <Text style={captionStyle}>{caption}</Text>}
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
