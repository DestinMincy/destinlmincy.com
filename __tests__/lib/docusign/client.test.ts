import assert from "node:assert/strict";
import test from "node:test";

import {
  asSignedPdf,
  buildEnvelopeDefinition,
  CONTRACT_ID_CUSTOM_FIELD,
  resolveRestBasePath,
} from "@/lib/docusign/client";

const OPTIONS = {
  pdfBuffer: Buffer.from("%PDF-1.7"),
  documentName: "Services agreement",
  signerEmail: "client@example.com",
  signerName: "client@example.com",
  adminEmail: "admin@example.com",
  adminName: "Admin",
  webhookUrl: "https://destinlmincy.com/api/webhooks/docusign",
  contractId: "contract-1",
};

test("a signed document is accepted only when it is a PDF, and is not copied", () => {
  const pdf = Buffer.from("%PDF-1.7 signed");
  assert.equal(asSignedPdf(pdf), pdf);

  // The SDK resolves an empty body as "".
  for (const notPdf of ["", Buffer.alloc(0), Buffer.from("<html>error</html>"), "%PDF-1.7", null]) {
    assert.throws(() => asSignedPdf(notPdf), /did not return a PDF/);
  }
});

test("the envelope asks Connect to HMAC-sign every notification", () => {
  const notification = buildEnvelopeDefinition(OPTIONS).eventNotification;

  assert.ok(notification, "the envelope must register a Connect notification");
  assert.equal(
    notification.includeHMAC,
    "true",
    "the webhook fails closed, so unsigned notifications would all be rejected",
  );
  assert.equal(notification.requireAcknowledgment, "true");
  assert.equal(notification.url, OPTIONS.webhookUrl);
});

test("a local http app URL sends without a Connect notification DocuSign would reject", () => {
  const envelope = buildEnvelopeDefinition({
    ...OPTIONS,
    webhookUrl: "http://localhost:3000/api/webhooks/docusign",
  });

  assert.equal(envelope.eventNotification, undefined);
  assert.equal(envelope.status, "sent");
});

test("the envelope subject stays within DocuSign's 100-character limit", () => {
  const subject = buildEnvelopeDefinition({
    ...OPTIONS,
    documentName: "A".repeat(200),
  }).emailSubject;

  assert.equal(subject?.length, 100);
  assert.ok(subject?.startsWith("Please sign: "));
});

test("the envelope routes the client signer before the admin countersigner", () => {
  const signers = buildEnvelopeDefinition(OPTIONS).recipients?.signers ?? [];

  assert.deepEqual(
    signers.map(({ email, routingOrder }) => [email, routingOrder]),
    [
      ["client@example.com", "1"],
      ["admin@example.com", "2"],
    ],
  );
});


test("the client signer is embeddable but still gets DocuSign's email", () => {
  const [client, admin] = buildEnvelopeDefinition(OPTIONS).recipients?.signers ?? [];

  assert.ok(client.clientUserId, "portal Review and sign needs a clientUserId");
  assert.equal(client.embeddedRecipientStartURL, "SIGN_AT_DOCUSIGN");
  assert.equal(admin.clientUserId, undefined, "the admin countersigns from email");
});

// ── Contract id custom field (recovery support) ──────────────────────────────

test("the envelope carries the contract id as a custom field", () => {
  const fields =
    buildEnvelopeDefinition(OPTIONS).customFields?.textCustomFields ?? [];

  const contractField = fields.find(
    (field) => field.name === CONTRACT_ID_CUSTOM_FIELD,
  );
  assert.ok(
    contractField,
    "recovery matches a lost send's envelope on this field",
  );
  assert.equal(contractField.value, "contract-1");
  assert.equal(contractField.show, "false", "it is internal bookkeeping");
});

// ── REST base path resolution ───────────────────────────────────────────────

test("the account's own base URI is used, not a guess from the OAuth host", () => {
  const basePath = resolveRestBasePath(
    [
      { accountId: "other-account", baseUri: "https://na2.docusign.net" },
      { accountId: "acct-1", baseUri: "https://na3.docusign.net" },
    ],
    "acct-1",
  );

  // The old behaviour hardcoded www.docusign.net for every production account.
  assert.equal(basePath, "https://na3.docusign.net/restapi");
});

test("a non-default account on a different host still resolves correctly", () => {
  const basePath = resolveRestBasePath(
    [
      { accountId: "acct-default", isDefault: "true", baseUri: "https://na1.docusign.net" },
      { accountId: "acct-eu", isDefault: "false", baseUri: "https://eu.docusign.net" },
    ],
    "acct-eu",
  );

  assert.equal(basePath, "https://eu.docusign.net/restapi");
});

test("an explicit override wins and needs no userinfo response", () => {
  assert.equal(
    resolveRestBasePath(undefined, "acct-1", "https://na3.docusign.net"),
    "https://na3.docusign.net/restapi",
  );
});

test("a trailing slash on a base URI does not double up", () => {
  assert.equal(
    resolveRestBasePath([{ accountId: "a", baseUri: "https://na3.docusign.net/" }], "a"),
    "https://na3.docusign.net/restapi",
  );
  assert.equal(
    resolveRestBasePath(undefined, "a", "https://na3.docusign.net/"),
    "https://na3.docusign.net/restapi",
  );
});

test("an account missing from userinfo is an error, not a guessed host", () => {
  assert.throws(
    () => resolveRestBasePath([{ accountId: "someone-else", baseUri: "https://na1.docusign.net" }], "acct-1"),
    /was not found in the userinfo response/,
  );
  assert.throws(() => resolveRestBasePath([], "acct-1"), /DOCUSIGN_REST_BASE_PATH/);
  assert.throws(() => resolveRestBasePath(undefined, "acct-1"), /acct-1/);
});

test("an account entry with no base URI is an error", () => {
  assert.throws(
    () => resolveRestBasePath([{ accountId: "acct-1" }], "acct-1"),
    /REST base URI is unknown/,
  );
});
