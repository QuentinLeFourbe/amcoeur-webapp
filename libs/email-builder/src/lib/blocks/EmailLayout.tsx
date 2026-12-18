import * as React from 'react';
import {
  Body,
  Column,
  Container,
  Font,
  Head,
  Hr,
  Html,
  Img,
  Link,
  Preview,
  Row,
  Section,
  Text,
} from '@react-email/components';

/**
 * Properties for the EmailLayout component.
 */
interface EmailLayoutProps {
  /** Brief text shown in the email client preview area */
  previewText?: string;
  /** Base URL for resolving static assets like logos and images */
  baseUrl?: string;
  /** Full URL for the unsubscription link in the footer */
  unsubscriptionUrl?: string;
  /** Contact email address displayed in the footer */
  contactEmail?: string;
  /** Public Facebook page URL displayed in the footer */
  facebookUrl?: string;
  /** Optional public Instagram profile URL displayed in the footer */
  instagramUrl?: string;
  /** Main content blocks of the email */
  children: React.ReactNode;
}

const DEFAULT_FACEBOOK_URL =
  'https://www.facebook.com/amcoeur.protection.animaux';

/**
 * The master layout component for all Amcoeur emails.
 * Handles brand consistency, responsive containers, headers, and footers.
 *
 * @param props - Layout configuration and children
 * @returns A complete React Email Html structure
 */
export const EmailLayout = ({
  previewText,
  baseUrl = '',
  unsubscriptionUrl = 'https://amcoeur.org/unsubscribe',
  contactEmail = 'contact@amcoeur.org',
  facebookUrl = DEFAULT_FACEBOOK_URL,
  instagramUrl,
  children,
}: EmailLayoutProps) => {
  const normalizedBaseUrl = baseUrl.replace(/\/+$/, '');
  const logoSrc = normalizedBaseUrl.startsWith('http')
    ? `${normalizedBaseUrl}/assets/amcoeur_logo.jpg`
    : 'cid:logo_amcoeur';

  return (
    <Html lang="fr">
      <Head>
        <Font
          fontFamily="Roboto"
          fallbackFontFamily="sans-serif"
          webFont={{
            url: 'https://fonts.gstatic.com/s/roboto/v27/KFOmCnqEu92Fr1Mu4mxKKTU1Kg.woff2',
            format: 'woff2',
          }}
          fontWeight={400}
          fontStyle="normal"
        />
        <Font
          fontFamily="Playfair Display"
          fallbackFontFamily="serif"
          webFont={{
            url: 'https://fonts.gstatic.com/s/playfairdisplay/v25/nuFvD7K83OMqlujE4aXxsDsPxZzkISDM.woff2',
            format: 'woff2',
          }}
          fontWeight={700}
          fontStyle="normal"
        />
      </Head>
      {previewText ? <Preview>{previewText}</Preview> : null}
      <Body style={main}>
        <Container style={container}>
          <Section style={accentBar}>&nbsp;</Section>
          <Section style={header}>
            <Row>
              <Column align="left" style={headerLeftColumn}>
                <Link href="https://amcoeur.org" style={headerLogoLink}>
                  <span style={logoBadgeHeader}>
                    <Img
                      src={logoSrc}
                      width="52"
                      alt="Amcoeur"
                      style={logoImage}
                    />
                  </span>
                  <span style={headerBrandText}>
                    <span style={headerBrandName}>Amcoeur</span>
                    <span style={headerBrandSubtitle}>Protection animale</span>
                  </span>
                </Link>
              </Column>
              <Column align="right" style={headerRightColumn}>
                <Link href="https://amcoeur.org/don" style={donatePill}>
                  Faire un don
                </Link>
              </Column>
            </Row>
          </Section>

          <Section style={content}>{children}</Section>

          <Section style={footer}>
            <span style={logoBadgeFooter}>
              <Img
                src={logoSrc}
                width="64"
                alt="Amcoeur"
                style={logoImage}
              />
            </span>
            <Text style={footerTagline}>
              Amcoeur — Association de protection animale
            </Text>
            <Text style={footerReassurance}>
              Ensemble pour le bien-être et l&apos;adoption des animaux
            </Text>

            <Text style={footerLinksWrapper}>
              <Link href="https://amcoeur.org/don" style={{ ...footerLink, fontWeight: 'bold' }}>
                Faire un don
              </Link>
              <span style={separator}>&nbsp;|&nbsp;</span>
              <Link href="https://amcoeur.org" style={footerLink}>
                Visiter notre site
              </Link>
              <span style={separator}>&nbsp;|&nbsp;</span>
              <Link href={`mailto:${contactEmail}`} style={footerLink}>
                Nous contacter
              </Link>
            </Text>

            <Text style={footerSocialWrapper}>
              <Link
                href={facebookUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={footerSocialLink}
              >
                Suivez-nous sur Facebook
              </Link>
              {instagramUrl && (
                <>
                  <span style={separator}>&nbsp;|&nbsp;</span>
                  <Link
                    href={instagramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={footerSocialLink}
                  >
                    Instagram
                  </Link>
                </>
              )}
            </Text>

            <Hr style={hr} />

            <Text style={footerDisclaimer}>
              Vous recevez ce mail car vous êtes inscrit à notre newsletter.
              <br />
              <Link href={unsubscriptionUrl} style={unsubscribeLink}>
                Se désinscrire de la newsletter
              </Link>
            </Text>
          </Section>
        </Container>
      </Body>
    </Html>
  );
};

const main = {
  backgroundColor: '#F5F5F5',
  margin: '0',
  padding: '24px 12px',
  fontFamily: 'Roboto, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
};

const container = {
  margin: '0 auto',
  width: '600px',
  maxWidth: '100%',
  backgroundColor: '#FFFFFF',
  borderRadius: '12px',
  border: '1px solid #EAEAEA',
  overflow: 'hidden',
};

const accentBar = {
  backgroundColor: '#E11D48',
  height: '6px',
  lineHeight: '6px',
  fontSize: '0',
};

const header = {
  backgroundColor: '#FFF5F7',
  borderBottom: '1px solid #FBCFE8',
};

const headerLeftColumn = {
  padding: '16px 12px 16px 32px',
  verticalAlign: 'middle' as const,
};

const headerRightColumn = {
  padding: '16px 32px 16px 12px',
  verticalAlign: 'middle' as const,
};

const headerLogoLink = {
  display: 'inline-block',
  textDecoration: 'none',
};

const logoBadgeBase = {
  display: 'inline-block',
  backgroundColor: '#FFFFFF',
  borderRadius: '10px',
};

const logoBadgeHeader = {
  ...logoBadgeBase,
  padding: '5px 8px',
  border: '1px solid #FBCFE8',
  verticalAlign: 'middle' as const,
};

const headerBrandText = {
  display: 'inline-block',
  verticalAlign: 'middle' as const,
  marginLeft: '12px',
};

const headerBrandName = {
  display: 'block',
  fontFamily: "'Playfair Display', Georgia, 'Times New Roman', serif",
  fontSize: '18px',
  lineHeight: '22px',
  fontWeight: '700',
  color: '#E11D48',
};

const headerBrandSubtitle = {
  display: 'block',
  fontSize: '11px',
  lineHeight: '15px',
  fontWeight: '500',
  color: '#6B7280',
};

const logoBadgeFooter = {
  ...logoBadgeBase,
  padding: '6px 12px',
  border: '1px solid #F0F0F0',
  margin: '0 auto',
};

const logoImage = {
  display: 'block',
  margin: '0 auto',
};

const donatePill = {
  display: 'inline-block',
  padding: '8px 14px',
  borderRadius: '999px',
  backgroundColor: '#FFFFFF',
  border: '1px solid #E11D48',
  color: '#E11D48',
  fontSize: '13px',
  fontWeight: '600',
  textDecoration: 'none',
};

const content = {
  padding: '24px 32px 16px',
};

const footer = {
  backgroundColor: '#FAFAFA',
  borderTop: '1px solid #F0F0F0',
  padding: '28px 32px 32px',
  textAlign: 'center' as const,
};

const footerTagline = {
  fontSize: '14px',
  fontWeight: '600',
  color: '#1F2937',
  margin: '12px 0 4px',
};

const footerReassurance = {
  fontSize: '12px',
  color: '#666666',
  margin: '0 0 14px',
};

const footerLinksWrapper = {
  fontSize: '13px',
  margin: '12px 0',
};

const footerLink = {
  color: '#E11D48',
  textDecoration: 'none',
};

const footerSocialWrapper = {
  fontSize: '13px',
  margin: '10px 0 0',
};

const footerSocialLink = {
  color: '#374151',
  textDecoration: 'underline',
};

const separator = {
  margin: '0 8px',
  color: '#D1D5DB',
};

const footerDisclaimer = {
  fontSize: '12px',
  color: '#666666',
  marginTop: '12px',
  marginBottom: '0',
  lineHeight: '20px',
};

const unsubscribeLink = {
  display: 'inline-block',
  padding: '6px 4px',
  color: '#666666',
  textDecoration: 'underline',
};

const hr = {
  borderColor: '#E5E7EB',
  margin: '16px 0',
};
