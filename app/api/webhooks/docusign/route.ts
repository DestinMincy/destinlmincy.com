import crypto from "node:crypto";

import { NextRequest, NextResponse } from "next/server";

import { prisma } from "@/lib/db/client";
import { completeSignedContract } from "@/lib/docusign/completion";
import {
  CLIENT_SIGNER_RECIPIENT_ID,
  type ClientSignerState,
  mapEnvelopeStatus,
  parseDocuSignTimestamp,
} from "@/lib/docusign/envelope-state";
import {
  applyInProgressEnvelope,
  applyUnmappedEnvelopeStatus,
  applyVoidedEnvelope,
} from "@/lib/docusign/progress";
import { recordIntegrationEvent } from "@/lib/integrations/events";

// DocuSign sends Connect notifications as XML (multipart/form-data or application/xml).
// We parse the relevant fields from the JSON-formatted Connect message if configured,
// or from the XML body in the default Connect format.

interface DocuSignConnectEvent {
  envelopeId?: string;
  status?: string;
  /**
   * The client signer (recipient "1"), when the notification carries
   * recipients. Absent means "not stated", never "not signed".
   */
  clientSigner?: ClientSignerState;
  /** When the envelope completed, if the notification says so. */
  completedAt?: Date | null;
}

/**
 * Verify the DocuSign Connect HMAC-SHA256 signature. Fails closed: with no
 * key configured, or no signature on the request, nothing is accepted.
 */
async function verifyHmac(rawBody: string, signature: string | null): Promise<boolean> {
  const key = process.env.DOCUSIGN_CONNECT_HMAC_KEY;
  if (!key) return false;
  if (!signature) return false;
  const expected = crypto
    .createHmac("sha256", key)
    .update(rawBody)
    .digest("base64");
  const expectedBuf = Buffer.from(expected, "base64");
  try {
    const actualBuf = Buffer.from(signature, "base64");
    if (expectedBuf.length !== actualBuf.length) return false;
    return crypto.timingSafeEqual(expectedBuf, actualBuf);
  } catch {
    return false;
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/**
 * The client signer from a JSON Connect message: recipient "1" in
 * `envelopeSummary.recipients.signers`, or the recipient a
 * `recipient-completed` event names.
 */
function clientSignerFromJson(
  event: unknown,
  data: Record<string, unknown>,
  summary: Record<string, unknown> | null,
): ClientSignerState | undefined {
  const signers = asRecord(summary?.["recipients"])?.["signers"];
  if (Array.isArray(signers)) {
    for (const raw of signers) {
      const signer = asRecord(raw);
      if (!signer || String(signer["recipientId"]) !== CLIENT_SIGNER_RECIPIENT_ID) {
        continue;
      }
      return {
        status: typeof signer["status"] === "string" ? signer["status"] : "",
        signedAt: parseDocuSignTimestamp(signer["signedDateTime"]),
      };
    }
  }
  if (
    event === "recipient-completed" &&
    String(data["recipientId"]) === CLIENT_SIGNER_RECIPIENT_ID
  ) {
    return { status: "completed", signedAt: null };
  }
  return undefined;
}

function parseConnectEvent(body: unknown): DocuSignConnectEvent {
  const b = asRecord(body);
  if (!b) return {};

  // DocuSign JSON Connect format:
  // { event, data: { envelopeId, envelopeSummary: { status, recipients } } }
  const data = asRecord(b["data"]);
  if (data && typeof data["envelopeId"] === "string") {
    const summary = asRecord(data["envelopeSummary"]);
    return {
      envelopeId: data["envelopeId"],
      status: typeof summary?.["status"] === "string" ? summary["status"] : undefined,
      clientSigner: clientSignerFromJson(b["event"], data, summary),
      completedAt: parseDocuSignTimestamp(summary?.["completedDateTime"]),
    };
  }

  // Flat PascalCase (DocuSign legacy JSON) takes precedence over camelCase.
  const envelopeId =
    typeof b["EnvelopeID"] === "string"
      ? b["EnvelopeID"]
      : typeof b["envelopeId"] === "string"
        ? b["envelopeId"]
        : undefined;
  const status =
    typeof b["Status"] === "string"
      ? b["Status"]
      : typeof b["status"] === "string"
        ? b["status"]
        : undefined;
  return { envelopeId, status };
}

function xmlField(xml: string, tag: string): string | undefined {
  return new RegExp(`<${tag}>([^<]+)</${tag}>`, "i").exec(xml)?.[1];
}

/**
 * The client signer from a legacy XML Connect message. XML recipient ids are
 * GUIDs, so the signer is the `<RecipientStatus>` with routing order 1 (the
 * admin countersigner is 2; see `buildEnvelopeDefinition`).
 */
function clientSignerFromXml(rawXml: string): ClientSignerState | undefined {
  for (const match of rawXml.matchAll(
    /<RecipientStatus>([\s\S]*?)<\/RecipientStatus>/gi,
  )) {
    const recipient = match[1];
    if (xmlField(recipient, "RoutingOrder")?.trim() !== CLIENT_SIGNER_RECIPIENT_ID) {
      continue;
    }
    return {
      status: xmlField(recipient, "Status") ?? "",
      signedAt: parseDocuSignTimestamp(xmlField(recipient, "Signed")),
    };
  }
  return undefined;
}

function parseConnectXml(rawBody: string): DocuSignConnectEvent {
  // Strip <RecipientStatuses>…</RecipientStatuses> so that the envelope-level
  // <Status> is not shadowed by a recipient-level <Status> that appears first.
  const strippedXml = rawBody.replace(
    /<RecipientStatuses[\s\S]*?<\/RecipientStatuses>/gi,
    "",
  );
  return {
    envelopeId: xmlField(strippedXml, "EnvelopeID"),
    status: xmlField(strippedXml, "Status"),
    clientSigner: clientSignerFromXml(rawBody),
    completedAt: parseDocuSignTimestamp(xmlField(strippedXml, "Completed")),
  };
}

export async function POST(req: NextRequest) {
  let parsed: DocuSignConnectEvent = {};

  const contentType = req.headers.get("content-type") ?? "";
  // Read the raw body first so we can verify the HMAC signature.
  const rawBody = await req.text();

  const hmacSignature = req.headers.get("x-docusign-signature-1");
  const hmacValid = await verifyHmac(rawBody, hmacSignature);
  if (!hmacValid) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }
  // Admin Today "Signals": last verified delivery.
  await recordIntegrationEvent({ source: "DOCUSIGN_WEBHOOK", ok: true });

  if (contentType.includes("application/json")) {
    try {
      const body: unknown = JSON.parse(rawBody);
      parsed = parseConnectEvent(body);
    } catch {
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }
  } else {
    // DocuSign Connect default sends XML.
    parsed = parseConnectXml(rawBody);
  }

  const { envelopeId, status: dsStatus } = parsed;

  if (!envelopeId || !dsStatus) {
    return NextResponse.json({ ok: true, message: "No envelope data" });
  }

  const contract = await prisma.contract.findFirst({
    where: { docusignEnvelopeId: envelopeId },
    select: { id: true, clientRelationshipId: true, status: true },
  });

  if (!contract) {
    // Unknown envelope — acknowledge and ignore.
    return NextResponse.json({ ok: true });
  }

  // Monotonic status advancement: never regress from a terminal state.
  if (contract.status === "COMPLETE" || contract.status === "VOIDED") {
    return NextResponse.json({ ok: true });
  }

  const newStatus = mapEnvelopeStatus(dsStatus);
  if (!newStatus) {
    // Intermediate status we don't map: update docusignStatus only.
    await applyUnmappedEnvelopeStatus(contract.id, dsStatus);
    return NextResponse.json({ ok: true });
  }

  if (newStatus === "COMPLETE") {
    // COMPLETE is written only after the signed PDF is in S3. Every other
    // outcome answers non-2xx so DocuSign Connect redelivers the notification.
    const result = await completeSignedContract({
      contractId: contract.id,
      clientRelationshipId: contract.clientRelationshipId,
      envelopeId,
      docusignStatus: dsStatus,
      completedAt: parsed.completedAt ?? null,
      clientSignedAt: parsed.clientSigner?.signedAt ?? null,
    });
    switch (result.status) {
      case "completed":
      case "already-complete":
        return NextResponse.json({ ok: true });
      case "in-progress":
        return NextResponse.json(
          { error: "Signed PDF archival already in progress" },
          { status: 409 },
        );
      case "storage-not-configured":
        return NextResponse.json(
          { error: "Signed PDF storage is not configured" },
          { status: 503 },
        );
      case "archive-failed":
        return NextResponse.json(
          { error: "Signed PDF archival failed" },
          { status: 500 },
        );
    }
  }

  if (newStatus === "VOIDED") {
    await applyVoidedEnvelope(contract.id, dsStatus);
    return NextResponse.json({ ok: true });
  }

  // Still out for signature. The envelope reads "sent"/"delivered" until both
  // parties have signed, so the client signer's own status decides between
  // SENT_FOR_SIGNING and CLIENT_SIGNED. The writes re-check the status, so a
  // late "sent"/"delivered" never walks a CLIENT_SIGNED or COMPLETE contract
  // back (see `lib/docusign/progress.ts`).
  await applyInProgressEnvelope(contract.id, {
    docusignStatus: dsStatus,
    signer: parsed.clientSigner ?? null,
  });

  return NextResponse.json({ ok: true });
}
