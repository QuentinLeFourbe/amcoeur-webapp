/**
 * Supported block types for the email builder.
 */
export type BlockType = 'title' | 'text' | 'image' | 'button';

/**
 * Represents a title block in the email.
 */
export interface TitleBlock {
  /** The type identifier for the block */
  type: 'title';
  /** The text content of the title */
  content: string;
}

/**
 * Represents a rich text block supporting Markdown.
 */
export interface TextBlock {
  /** The type identifier for the block */
  type: 'text';
  /** The Markdown content of the block */
  markdown: string;
}

export type ImageDisplaySizePreset = 'full' | 'medium' | 'small' | 'custom';

export type ImageClickActionMode = 'none' | 'zoom' | 'link';

/**
 * Represents an image block that can contain up to 3 images.
 */
export interface ImageBlock {
  /** The type identifier for the block */
  type: 'image';
  /** The layout configuration for the images */
  layout: 'single' | 'duo' | 'trio';
  /** The list of images to display in this block */
  images: {
    /** The absolute URL of the image */
    url: string;
    /** Optional alternative text for accessibility */
    alt?: string;
    /** Display size preset for the image */
    displaySize?: ImageDisplaySizePreset;
    /** Optional maximum height of the image in pixels (used in custom mode or legacy snapshots) */
    maxHeight?: number;
    /** Optional caption text displayed below the image */
    caption?: string;
    /** Optional click behavior: open HD image to zoom/print, redirect to linkUrl, or static */
    clickAction?: ImageClickActionMode;
    /** Custom destination URL when clickAction is 'link' */
    linkUrl?: string;
    /** Whether to render a small zoom/print hint below zoomable images */
    showZoomHint?: boolean;
  }[];
}

export type ButtonVariant = 'primary' | 'secondary';

export type ButtonAlign = 'center' | 'left';

/**
 * Represents a Call-To-Action button block in the email.
 */
export interface ButtonBlock {
  /** The type identifier for the block */
  type: 'button';
  /** Visible text label on the CTA button */
  label: string;
  /** Destination HTTP(S) URL opened when clicking the button */
  url: string;
  /** Visual style variant of the CTA button */
  variant?: ButtonVariant;
  /** Horizontal alignment inside the email container */
  align?: ButtonAlign;
}

/**
 * Union type representing any possible email block.
 */
export type EmailBlock = TitleBlock | TextBlock | ImageBlock | ButtonBlock;

/**
 * The complete data structure for an email campaign.
 */
export interface EmailPayload {
  /** The email subject line */
  subject: string;
  /** An ordered array of blocks composing the email body */
  blocks: EmailBlock[];
}
