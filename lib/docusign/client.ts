import { createRequire } from "node:module";

import type docusign from "docusign-esign";

import {
  CLIENT_SIGNER_RECIPIENT_ID,
  type ClientSignerState,
  EnvelopeNotAttemptedError,
  parseDocuSignTimestamp,
} from "@/lib/docusign/envelope-state";

type DocuSignSdk = typeof docusign;

let sdk: DocuSignSdk | undefined;

/**
 * docusign-esign ships UMD wrappers with AMD `define()` calls that the
 * bundler cannot parse, in the bundle and in externals tracing alike. The
 * package is loaded here with a Node `require` created at runtime, invoked
 * through `Reflect.apply` so the bundler does not rewrite the call, which
 * keeps the package out of the build graph and lets Node resolve it from
 * node_modules on the server. A plain `require("docusign-esign")` or a
 * static import breaks `next build`.
 */
function loadDocuSign(): DocuSignSdk {
  if (!sdk) {
    const nodeRequire = createRequire(import.meta.url);
    sdk = Reflect.apply(nodeRequire, undefined, ["docusign-esign"]) as DocuSignSdk;
  }
  return sdk;
}

function getDocuSignConfig() {
  const integrationKey = process.env.DOCUSIGN_INTEGRATION_KEY;
  const accountId = process.env.DOCUSIGN_ACCOUNT_ID;
  const privateKeyRaw = process.env.DOCUSIGN_PRIVATE_KEY;
  const oauthBasePath =
    process.env.DOCUSIGN_OAUTH_BASE_PATH ?? "account-d.docusign.com";
  const impersonatedUserId = process.env.DOCUSIGN_IMPERSONATED_USER_ID;
  // Optional escape hatch: skips the userinfo lookup when the account's REST
  // base URI is already known (or when egress to the OAuth host is limited).
  const restBasePathOverride = process.env.DOCUSIGN_REST_BASE_PATH;

  if (!integrationKey || !accountId || !privateKeyRaw || !impersonatedUserId) {
    throw new Error(
      "DocuSign env vars not configured: DOCUSIGN_INTEGRATION_KEY, DOCUSIGN_ACCOUNT_ID, DOCUSIGN_PRIVATE_KEY, DOCUSIGN_IMPERSONATED_USER_ID",
    );
  }

  const privateKey = privateKeyRaw.replace(/\\n/g, "\n");

  return {
    integrationKey,
    accountId,
    privateKey,
    oauthBasePath,
    impersonatedUserId,
    restBasePathOverride,
  };
}

/** One account entry from the OAuth `userinfo` response. */
export interface DocuSignAccountInfo {
  accountId?: string;
  isDefault?: string | boolean;
  baseUri?: string;
}

/**
 * Picks the REST base path for the configured account.
 *
 * DocuSign assigns each account a base URI (`https://na3.docusign.net`,
 * `https://eu.docusign.net`, and so on). Deriving it from the OAuth host, as
 * this module used to, is only correct for accounts that happen to live on
 * `www.docusign.net`, and silently targets the wrong host for every other
 * production account. The account's own `base_uri` from `userinfo` is the
 * authoritative value.
 *
 * An explicit override wins so a deployment can pin the host. Otherwise the
 * entry whose `accountId` matches the configured account is used. A mismatch
 * is an error rather than a fallback: guessing the host is what this function
 * exists to stop.
 */
export function resolveRestBasePath(
  accounts: DocuSignAccountInfo[] | undefined,
  accountId: string,
  override?: string,
): string {
  if (override) {
    return `${override.replace(/\/+$/, "")}/restapi`;
  }

  const match = accounts?.find((account) => account.accountId === accountId);
  if (!match?.baseUri) {
    throw new Error(
      `DocuSign account ${accountId} was not found in the userinfo response, ` +
        "so its REST base URI is unknown. Check DOCUSIGN_ACCOUNT_ID, or set " +
        "DOCUSIGN_REST_BASE_PATH explicitly.",
    );
  }

  return `${match.baseUri.replace(/\/+$/, "")}/restapi`;
}

interface DocuSignSession {
  client: docusign.ApiClient;
  accountId: string;
}

const TOKEN_LIFETIME_SECONDS = 3600;
/** A cached client is replaced this long before its token expires. */
const TOKEN_REFRESH_MARGIN_SECONDS = 300;

let cachedSession: { session: Promise<DocuSignSession>; expiresAt: number } | undefined;

/**
 * The authenticated API client, shared across calls until five minutes
 * before its token expires, so one operation is one token grant at most. The
 * promise is what is cached, so concurrent callers share a single grant; a
 * failed grant is dropped and the next call tries again.
 */
export function getDocuSignApiClient(): Promise<DocuSignSession> {
  const now = Date.now();
  if (cachedSession && now < cachedSession.expiresAt) return cachedSession.session;

  const entry = {
    session: createDocuSignApiClient(),
    expiresAt: now + (TOKEN_LIFETIME_SECONDS - TOKEN_REFRESH_MARGIN_SECONDS) * 1000,
  };
  cachedSession = entry;
  entry.session.catch(() => {
    if (cachedSession === entry) cachedSession = undefined;
  });
  return entry.session;
}

async function createDocuSignApiClient(): Promise<DocuSignSession> {
  const config = getDocuSignConfig();

  const apiClient = new (loadDocuSign().ApiClient)();
  apiClient.setOAuthBasePath(config.oauthBasePath);

  let response: Awaited<ReturnType<typeof apiClient.requestJWTUserToken>>;
  try {
    response = await apiClient.requestJWTUserToken(
      config.integrationKey,
      config.impersonatedUserId,
      ["signature", "impersonation"],
      Buffer.from(config.privateKey),
      TOKEN_LIFETIME_SECONDS,
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    const body = (err as { response?: { body?: string | { error?: string } } })
      ?.response?.body;
    const bodyStr =
      typeof body === "string" ? body : body ? JSON.stringify(body) : "";
    if (msg.includes("consent_required") || bodyStr.includes("consent_required")) {
      const appUrl = (
        process.env.NEXT_PUBLIC_APP_URL?.trim() || "https://destinlmincy.com"
      ).replace(/\/+$/, "");
      // DocuSign only needs somewhere to land after consent is granted; the
      // code it appends is not used. The integration key's redirect URIs
      // must list this exact URL.
      const consentUrl =
        `https://${config.oauthBasePath}/oauth/auth?response_type=code` +
        `&scope=signature%20impersonation` +
        `&client_id=${config.integrationKey}` +
        `&redirect_uri=${encodeURIComponent(`${appUrl}/admin`)}`;
      throw new Error(
        `DocuSign JWT consent required. Visit: ${consentUrl}`,
      );
    }
    throw err;
  }

  const accessToken = response.body.access_token;
  apiClient.addDefaultHeader("Authorization", `Bearer ${accessToken}`);

  let basePath: string;
  if (config.restBasePathOverride) {
    basePath = resolveRestBasePath(
      undefined,
      config.accountId,
      config.restBasePathOverride,
    );
  } else {
    const userInfo = (await apiClient.getUserInfo(accessToken)) as {
      accounts?: DocuSignAccountInfo[];
    };
    basePath = resolveRestBasePath(userInfo?.accounts, config.accountId);
  }
  apiClient.setBasePath(basePath);

  return { client: apiClient, accountId: config.accountId };
}

export interface SendEnvelopeOptions {
  pdfBuffer: Buffer;
  documentName: string;
  signerEmail: string;
  signerName: string;
  adminEmail: string;
  adminName: string;
  webhookUrl: string;
  /**
   * The app's contract id, stamped onto the envelope as a custom field. It is
   * what lets recovery find an envelope DocuSign created for a send that
   * crashed before the id was written back (see `lib/docusign/recovery.ts`).
   */
  contractId: string;
}

/** Envelope custom field carrying the app's contract id. */
export const CONTRACT_ID_CUSTOM_FIELD = "appContractId";

/**
 * Builds the envelope: one client signer plus admin countersignature, with a
 * Connect notification back to `webhookUrl`. Connect signs each notification
 * (`includeHMAC`), because the webhook rejects unsigned requests.
 */
export function buildEnvelopeDefinition(
  options: SendEnvelopeOptions,
): docusign.EnvelopeDefinition {
  const docBase64 = options.pdfBuffer.toString("base64");

  const document: docusign.Document = {
    documentBase64: docBase64,
    name: options.documentName,
    fileExtension: "pdf",
    documentId: "1",
  };

  const clientSigner: docusign.Signer = {
    email: options.signerEmail,
    name: options.signerName,
    recipientId: CLIENT_SIGNER_RECIPIENT_ID,
    routingOrder: "1",
    // Makes the signer embeddable, so the portal's "Review and sign" can open
    // a recipient view (createClientSigningView). SIGN_AT_DOCUSIGN keeps
    // DocuSign's own signing email working as before.
    clientUserId: options.contractId,
    embeddedRecipientStartURL: "SIGN_AT_DOCUSIGN",
    tabs: {
      signHereTabs: [
        {
          anchorString: "Client signature",
          anchorXOffset: "0",
          // Offset upward past the label to land on the signature line above it.
          anchorYOffset: "-40",
          anchorUnits: "pixels",
        } as docusign.SignHere,
      ],
    },
  };

  const adminSigner: docusign.Signer = {
    email: options.adminEmail,
    name: options.adminName,
    recipientId: "2",
    routingOrder: "2",
    tabs: {
      signHereTabs: [
        {
          anchorString: "Admin signature",
          anchorXOffset: "0",
          // Offset upward past the label to land on the signature line above it.
          anchorYOffset: "-40",
          anchorUnits: "pixels",
        } as docusign.SignHere,
      ],
    },
  };

  return {
    // DocuSign rejects an envelope whose subject is longer than 100 characters.
    emailSubject: `Please sign: ${options.documentName}`.slice(0, 100),
    documents: [document],
    recipients: {
      signers: [clientSigner, adminSigner],
    },
    status: "sent",
    // Written so an interrupted send can be matched back to its contract.
    customFields: {
      textCustomFields: [
        {
          name: CONTRACT_ID_CUSTOM_FIELD,
          value: options.contractId,
          show: "false",
          required: "false",
        },
      ] as docusign.TextCustomField[],
    },
    // DocuSign only calls https listeners and rejects the whole envelope
    // (HTTPS_REQUIRED_FOR_CONNECT_LISTENER) for anything else, so a local
    // http app URL sends without a per-envelope webhook; Sync status and
    // Check status read the envelope instead.
    ...(isHttpsUrl(options.webhookUrl)
      ? {
          eventNotification: {
            url: options.webhookUrl,
            loggingEnabled: "true",
            requireAcknowledgment: "true",
            includeHMAC: "true",
            envelopeEvents: [
              { envelopeEventStatusCode: "sent" },
              { envelopeEventStatusCode: "delivered" },
              { envelopeEventStatusCode: "completed" },
              { envelopeEventStatusCode: "declined" },
              { envelopeEventStatusCode: "voided" },
            ] as docusign.EnvelopeEvent[],
            recipientEvents: [
              { recipientEventStatusCode: "Sent" },
              { recipientEventStatusCode: "Delivered" },
              { recipientEventStatusCode: "Completed" },
              { recipientEventStatusCode: "Declined" },
            ] as docusign.RecipientEvent[],
          },
        }
      : {}),
  };
}

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Creates a DocuSign envelope from `buildEnvelopeDefinition`.
 * Returns the envelope ID and current status.
 *
 * A failure to authenticate throws `EnvelopeNotAttemptedError`: the create
 * request was never made, so the caller can release its send claim.
 */
export async function sendEnvelopeForSigning(
  options: SendEnvelopeOptions,
): Promise<{ envelopeId: string; status: string }> {
  const { client, accountId } = await getDocuSignApiClient().catch(
    (error: unknown) => {
      throw new EnvelopeNotAttemptedError(describeDocuSignError(error));
    },
  );
  const envelopesApi = new (loadDocuSign().EnvelopesApi)(client);

  const result = await envelopesApi.createEnvelope(accountId, {
    envelopeDefinition: buildEnvelopeDefinition(options),
  });

  return {
    envelopeId: result.envelopeId ?? "",
    status: result.status ?? "sent",
  };
}

export type ClientSigningViewResult =
  | { status: "ok"; url: string }
  /**
   * The envelope's client signer has no clientUserId: it was sent before
   * embedded signing existed, so it can only be signed from DocuSign's email.
   */
  | { status: "not-embeddable" };

/**
 * Creates a one-time DocuSign signing URL for the envelope's client signer
 * (recipientId "1"). The recipient's own name, email and clientUserId are read
 * from DocuSign, so the view always matches the recipient that was sent.
 */
export async function createClientSigningView(
  envelopeId: string,
  returnUrl: string,
): Promise<ClientSigningViewResult> {
  const { client, accountId } = await getDocuSignApiClient();
  const envelopesApi = new (loadDocuSign().EnvelopesApi)(client);

  const recipients = await envelopesApi.listRecipients(accountId, envelopeId, {});
  const signer = recipients.signers?.find(
    (s) => s.recipientId === CLIENT_SIGNER_RECIPIENT_ID,
  );
  if (!signer?.clientUserId || !signer.email || !signer.name) {
    return { status: "not-embeddable" };
  }

  const view = await envelopesApi.createRecipientView(accountId, envelopeId, {
    recipientViewRequest: {
      returnUrl,
      authenticationMethod: "none",
      email: signer.email,
      userName: signer.name,
      clientUserId: signer.clientUserId,
      recipientId: CLIENT_SIGNER_RECIPIENT_ID,
    },
  });
  if (!view.url) throw new Error("DocuSign returned no signing URL.");
  return { status: "ok", url: view.url };
}

/**
 * Downloads the final signed PDF from DocuSign as a Buffer.
 */
export async function downloadSignedPdf(
  envelopeId: string,
): Promise<Buffer> {
  const { client, accountId } = await getDocuSignApiClient();
  const envelopesApi = new (loadDocuSign().EnvelopesApi)(client);

  return asSignedPdf(
    await envelopesApi.getDocument(accountId, envelopeId, "combined", {}),
  );
}

/**
 * The SDK resolves a PDF download as a Buffer, and an empty body as an empty
 * string. Anything that is not a PDF throws, so an empty or error response is
 * never archived as the signed contract.
 */
export function asSignedPdf(data: unknown): Buffer {
  if (!Buffer.isBuffer(data) || data.subarray(0, 5).toString("latin1") !== "%PDF-") {
    throw new Error("DocuSign did not return a PDF for the signed document.");
  }
  return data;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Finds the envelopes DocuSign holds for one of the app's contracts, matched
 * on the `appContractId` custom field that `buildEnvelopeDefinition` stamps.
 *
 * This is what makes a crashed send recoverable without risking a duplicate:
 * the app can ask DocuSign whether an envelope was actually created before it
 * releases a send claim. Errors propagate rather than resolving to an empty
 * list, because callers treat "empty" as proof no envelope exists.
 *
 * `listStatusChanges` requires a `from_date`. `claimedAt` is when the send
 * was claimed (or, for a claim with no timestamp, when the contract was
 * created), and the search starts a day before it to absorb clock skew.
 */
export async function findEnvelopesForContract(
  contractId: string,
  claimedAt: Date,
): Promise<{ envelopeId: string; status: string }[]> {
  const { client, accountId } = await getDocuSignApiClient();
  const envelopesApi = new (loadDocuSign().EnvelopesApi)(client);

  const result = await envelopesApi.listStatusChanges(accountId, {
    fromDate: new Date(claimedAt.getTime() - DAY_MS).toISOString(),
    // DocuSign's filter syntax for a text custom field.
    customField: `${CONTRACT_ID_CUSTOM_FIELD}=${contractId}`,
  });

  const envelopes = result?.envelopes ?? [];
  return envelopes
    .filter((envelope) => Boolean(envelope.envelopeId))
    .map((envelope) => ({
      envelopeId: envelope.envelopeId as string,
      status: envelope.status ?? "sent",
    }));
}

/**
 * Reads one envelope's current status, for reconciling a contract whose
 * Connect notification never arrived.
 */
export async function getEnvelopeStatus(
  envelopeId: string,
): Promise<{ envelopeId: string; status: string; completedAt: Date | null }> {
  const { client, accountId } = await getDocuSignApiClient();
  const envelopesApi = new (loadDocuSign().EnvelopesApi)(client);

  const envelope = await envelopesApi.getEnvelope(accountId, envelopeId, {});
  return {
    envelopeId: envelope.envelopeId ?? envelopeId,
    status: envelope.status ?? "sent",
    completedAt: parseDocuSignTimestamp(envelope.completedDateTime),
  };
}

/**
 * Reads the client signer (recipient "1") from DocuSign, for "Sync status".
 * The envelope status stays "sent"/"delivered" until both parties have
 * signed, so this is the only way to learn the client is done. Returns null
 * when the envelope has no such recipient.
 */
export async function getClientSignerState(
  envelopeId: string,
): Promise<ClientSignerState | null> {
  const { client, accountId } = await getDocuSignApiClient();
  const envelopesApi = new (loadDocuSign().EnvelopesApi)(client);

  const recipients = await envelopesApi.listRecipients(accountId, envelopeId, {});
  const signer = recipients.signers?.find(
    (s) => s.recipientId === CLIENT_SIGNER_RECIPIENT_ID,
  );
  if (!signer) return null;
  return {
    status: signer.status ?? "",
    signedAt: parseDocuSignTimestamp(signer.signedDateTime),
  };
}

/**
 * Asks DocuSign to send an in-process envelope again (the signing email goes
 * back out to the current recipient). Used by the admin contract Resend
 * (Unit 17 R6); the 24-hour limit is enforced by the caller.
 */
export async function resendEnvelope(envelopeId: string): Promise<void> {
  const { client, accountId } = await getDocuSignApiClient();
  const envelopesApi = new (loadDocuSign().EnvelopesApi)(client);

  await envelopesApi.update(accountId, envelopeId, {
    resendEnvelope: "true",
    envelope: {},
  });
}

/**
 * A log-safe description of a DocuSign SDK error: the message plus DocuSign's
 * own `errorCode` and `message` from the response body. Never the request or
 * its headers, which carry the access token.
 */
export function describeDocuSignError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  // The SDK surfaces axios errors (`response.data`) and older superagent ones
  // (`response.body`).
  const response = (error as { response?: { body?: unknown; data?: unknown } } | null)?.response;
  const body = response?.data ?? response?.body;
  let detail: { errorCode?: unknown; message?: unknown } | null = null;
  if (body && typeof body === "object") {
    detail = body as { errorCode?: unknown; message?: unknown };
  } else if (typeof body === "string") {
    try {
      detail = JSON.parse(body) as { errorCode?: unknown; message?: unknown };
    } catch {
      detail = null;
    }
  }
  if (!detail || (detail.errorCode === undefined && detail.message === undefined)) return message;
  return `${message} (${String(detail.errorCode ?? "no code")}: ${String(detail.message ?? "")})`;
}
