import { errorMessage } from "@/lib/errors";
import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2";

/**
 * Email delivery through Amazon SES (Unit 17 R9). One message per recipient,
 * plain text plus a minimal HTML part, no tracking. Credentials come from the
 * AWS SDK default chain (env keys, a profile, or an instance role).
 *
 * `sendEmail` never throws: notifications must not fail or slow the action
 * that triggered them. Unconfigured means "skipped"; an SES error is logged
 * (message only) and returned as "failed".
 */

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** Where a reply goes. Client emails reply to Destin. */
  replyTo?: string | null;
}

export type SendEmailResult =
  | { status: "sent" }
  /** `NOTIFY_FROM_EMAIL` or `AWS_REGION` is unset. Nothing was sent. */
  | { status: "skipped" }
  | { status: "failed" };

interface NotificationConfig {
  from: string;
  region: string;
}

/** The sender and SES region, or null while notifications are off. */
export function notificationConfig(): NotificationConfig | null {
  const from = process.env.NOTIFY_FROM_EMAIL?.trim();
  const region = process.env.AWS_REGION?.trim();
  return from && region ? { from, region } : null;
}

/** The one log line for an email that was not sent because SES is not set up. */
export function logNotificationSkipped(what: string): void {
  console.info(
    `Email notifications are off (NOTIFY_FROM_EMAIL or AWS_REGION is unset), skipped: ${what}`,
  );
}

let cachedClient: { region: string; client: SESv2Client } | null = null;

function sesClient(region: string): SESv2Client {
  if (cachedClient?.region !== region) {
    cachedClient = { region, client: new SESv2Client({ region }) };
  }
  return cachedClient.client;
}

export async function sendEmail(message: EmailMessage): Promise<SendEmailResult> {
  const config = notificationConfig();
  if (!config) {
    logNotificationSkipped(message.subject);
    return { status: "skipped" };
  }

  try {
    await sesClient(config.region).send(
      new SendEmailCommand({
        FromEmailAddress: config.from,
        Destination: { ToAddresses: [message.to] },
        ...(message.replyTo ? { ReplyToAddresses: [message.replyTo] } : {}),
        Content: {
          Simple: {
            // A header is one line: a line break typed into a title must
            // not reach it.
            Subject: { Data: message.subject.replace(/[\r\n]+/g, " "), Charset: "UTF-8" },
            Body: {
              Text: { Data: message.text, Charset: "UTF-8" },
              Html: { Data: message.html, Charset: "UTF-8" },
            },
          },
        },
      }),
    );
    return { status: "sent" };
  } catch (error: unknown) {
    // Message only: SDK errors can carry request metadata.
    console.error(
      "Failed to send a notification email",
      errorMessage(error),
    );
    return { status: "failed" };
  }
}
