import nodemailer, { type SendMailOptions, type Transporter } from "nodemailer";

import { logger } from "../utils/logger.js";

export interface MailAttachment {
  filename?: string;
  path?: string;
  content?: string | Buffer;
  contentType?: string;
  cid?: string;
}

export interface MailMessage {
  to?: string | string[];
  from?: string;
  replyTo?: string;
  subject?: string;
  text?: string;
  html?: string;
  headers?: Record<string, string | string[]>;
  attachments?: MailAttachment[];
}

export interface MailProvider {
  send(message: MailMessage): Promise<void>;
  verify(): Promise<void>;
}

export interface OvhSmtpProviderOptions {
  host?: string;
  port?: number;
  secure?: boolean;
  user?: string;
  pass?: string;
  senderName?: string;
  connectionTimeout?: number;
  greetingTimeout?: number;
  socketTimeout?: number;
  maxRetries?: number;
  baseRetryDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
  transporter?: Pick<Transporter, "sendMail" | "verify">;
}

const DEFAULT_SMTP_HOST = "ssl0.ovh.net";
const DEFAULT_SMTP_PORT = 465;
const DEFAULT_SENDER_NAME = "Amcoeur";
const DEFAULT_CONNECTION_TIMEOUT_MS = 10_000;
const DEFAULT_GREETING_TIMEOUT_MS = 10_000;
const DEFAULT_SOCKET_TIMEOUT_MS = 30_000;
const DEFAULT_MAX_RETRIES = 3;
const DEFAULT_BASE_RETRY_DELAY_MS = 500;

const TRANSIENT_ERROR_CODES = new Set([
  "ETIMEDOUT",
  "ECONNECTION",
  "ECONNRESET",
  "ECONNREFUSED",
  "ESOCKET",
  "EAI_AGAIN",
  "ENOTFOUND",
  "EPIPE",
  "EHOSTUNREACH",
  "ENETUNREACH",
]);

interface SmtpErrorLike {
  code?: unknown;
  responseCode?: unknown;
  message?: unknown;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

/**
 * Formats a sender email address with a display name unless it is already formatted.
 */
export const formatSenderAddress = (
  email: string | undefined,
  displayName = DEFAULT_SENDER_NAME,
): string | undefined => {
  const trimmed = email?.trim();
  if (!trimmed) {
    return undefined;
  }
  if (trimmed.includes("<") && trimmed.includes(">")) {
    return trimmed;
  }
  return `${displayName} <${trimmed}>`;
};

/**
 * Determines whether an SMTP or network error is transient and eligible for retry.
 * Permanent 5xx SMTP responses and authentication failures are never retried.
 */
export const isTransientSmtpError = (err: unknown): boolean => {
  if (!isRecord(err)) {
    return false;
  }

  const smtpError = err as SmtpErrorLike;

  if (typeof smtpError.responseCode === "number") {
    return smtpError.responseCode >= 400 && smtpError.responseCode < 500;
  }

  if (typeof smtpError.code === "string") {
    return TRANSIENT_ERROR_CODES.has(smtpError.code.toUpperCase());
  }

  return false;
};

const extractErrorMessage = (err: unknown): string => {
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return String(err);
};

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/**
 * OVH SMTP implementation of the MailProvider abstraction with explicit timeouts
 * and exponential-backoff retries on transient 4xx and network failures.
 */
export class OvhSmtpProvider implements MailProvider {
  private readonly transporter: Pick<Transporter, "sendMail" | "verify">;
  private readonly senderEmail: string | undefined;
  private readonly senderName: string;
  private readonly maxRetries: number;
  private readonly baseRetryDelayMs: number;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(options: OvhSmtpProviderOptions = {}) {
    this.senderEmail = options.user ?? process.env.NOREPLY_EMAIL;
    this.senderName = options.senderName ?? DEFAULT_SENDER_NAME;
    this.maxRetries = Math.max(0, options.maxRetries ?? DEFAULT_MAX_RETRIES);
    this.baseRetryDelayMs = Math.max(
      0,
      options.baseRetryDelayMs ?? DEFAULT_BASE_RETRY_DELAY_MS,
    );
    this.sleep = options.sleep ?? defaultSleep;

    this.transporter =
      options.transporter ??
      nodemailer.createTransport({
        host: options.host ?? DEFAULT_SMTP_HOST,
        port: options.port ?? DEFAULT_SMTP_PORT,
        secure: options.secure ?? true,
        auth: {
          user: this.senderEmail,
          pass: options.pass ?? process.env.NOREPLY_EMAIL_PASSWORD,
        },
        connectionTimeout:
          options.connectionTimeout ?? DEFAULT_CONNECTION_TIMEOUT_MS,
        greetingTimeout:
          options.greetingTimeout ?? DEFAULT_GREETING_TIMEOUT_MS,
        socketTimeout: options.socketTimeout ?? DEFAULT_SOCKET_TIMEOUT_MS,
      });
  }

  async verify(): Promise<void> {
    await this.transporter.verify();
  }

  async send(message: MailMessage): Promise<void> {
    const resolvedFrom =
      message.from ??
      formatSenderAddress(
        this.senderEmail ?? process.env.NOREPLY_EMAIL,
        this.senderName,
      );

    const mailOptions: SendMailOptions = {
      ...message,
      from: resolvedFrom,
    };

    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      try {
        await this.transporter.sendMail(mailOptions);
        return;
      } catch (err: unknown) {
        const shouldRetry =
          attempt < this.maxRetries && isTransientSmtpError(err);

        if (!shouldRetry) {
          throw new Error(
            `Erreur lors de l'envoi du mail: ${extractErrorMessage(err)}`,
            { cause: err },
          );
        }

        const delayMs = this.baseRetryDelayMs * 2 ** attempt;
        logger.warn(
          `Transient SMTP error on attempt ${attempt + 1}/${this.maxRetries + 1}; retrying in ${delayMs}ms`,
          err,
        );
        await this.sleep(delayMs);
      }
    }
  }
}

export const defaultMailProvider = new OvhSmtpProvider();

if (!process.env.VITEST && process.env.NODE_ENV !== "test") {
  defaultMailProvider
    .verify()
    .then(() => {
      logger.info("Email server is ready to take our messages");
    })
    .catch((error: unknown) => {
      logger.error("SMTP connection verification failed:", error);
    });
}

/**
 * Sends an email via the active mail provider.
 */
export const sendEmail = async (mailOptions: MailMessage): Promise<void> => {
  await defaultMailProvider.send(mailOptions);
};
