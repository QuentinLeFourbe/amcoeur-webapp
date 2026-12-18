import * as React from 'react';
import { Section, Markdown } from '@react-email/components';
import { TextBlock } from '../types';

const bodyFontFamily =
  'Roboto, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
const headingFontFamily =
  "'Playfair Display', Georgia, 'Times New Roman', serif";

/**
 * A rich text block component supporting Markdown.
 * Renders paragraphs, lists, links, blockquotes, and headings using brand typography and colors.
 *
 * @param props - The text block data containing the Markdown string
 * @returns A styled Section containing the rendered Markdown
 */
export const BlockText = ({ markdown }: TextBlock) => {
  return (
    <Section style={section}>
      <Markdown
        markdownCustomStyles={{
          h1: {
            fontSize: '22px',
            lineHeight: '30px',
            color: '#E11D48',
            fontFamily: headingFontFamily,
          },
          h2: {
            fontSize: '18px',
            lineHeight: '26px',
            color: '#BE123C',
            fontFamily: headingFontFamily,
          },
          h3: {
            fontSize: '16px',
            lineHeight: '24px',
            fontWeight: '700',
            color: '#1F2937',
            fontFamily: bodyFontFamily,
          },
          p: {
            fontSize: '16px',
            lineHeight: '26px',
            color: '#333333',
            textAlign: 'left' as const,
            fontFamily: bodyFontFamily,
          },
          li: {
            fontSize: '16px',
            lineHeight: '24px',
            color: '#333333',
            fontFamily: bodyFontFamily,
          },
          link: {
            color: '#E11D48',
            textDecoration: 'underline',
          },
          blockQuote: {
            borderLeft: '3px solid #E11D48',
            backgroundColor: '#FFF0F5',
            padding: '10px 14px',
            margin: '12px 0',
            color: '#374151',
            fontFamily: bodyFontFamily,
          },
        }}
      >
        {markdown}
      </Markdown>
    </Section>
  );
};

const section = {
  margin: '16px 0',
};
