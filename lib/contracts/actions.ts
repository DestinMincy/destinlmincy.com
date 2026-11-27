"use server";

import { randomUUID } from "node:crypto";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getAdminUser } from "@/lib/auth/require-admin";
import { prisma } from "@/lib/db/client";
import { Prisma } from "@/lib/generated/prisma/client";
import type {
  CreateTemplateFormState,
  GenerateContractState,
  SaveDraftState,
  TemplateSnapshot,
  TemplateVariable,
} from "@/lib/contracts/types";
import {
  CONTRACT_TITLE_MAX_LENGTH,
  FIELD_VALUE_MAX_LENGTH,
} from "@/lib/contracts/types";
import type { PublishTemplateResult } from "@/lib/contracts/queries";
import { upgradeSnapshotFeeSchedules } from "@/lib/contracts/fees";
import {
  publishContractTemplateVersion,
  saveContractTemplateDraftSnapshot,
} from "@/lib/contracts/queries";
import { parseTemplateSnapshot } from "@/lib/contracts/template-validation";
import { isValidEmail } from "@/lib/relationships/validation";
import { generateContractPdf } from "@/lib/pdf/generate";
import {
  deleteFromPrivateS3,
  downloadFromPrivateS3,
  uploadToPrivateS3,
} from "@/lib/storage/s3";
import {
  findEnvelopesForContract,
  getClientSignerState,
  getEnvelopeStatus,
  resendEnvelope,
  sendEnvelopeForSigning,
} from "@/lib/docusign/client";
import {
  checkSendStatus,
  recoverInterruptedSend,
  reconcileContractStatus,
} from "@/lib/docusign/recovery";
import { describeDocuSignError, downloadSignedPdf } from "@/lib/docusign/client";
import { sendContractToDocuSign } from "@/lib/docusign/workflow";
import { resendContract } from "@/lib/docusign/resend";

const NOT_AUTHORIZED = "You are not authorized to do that.";
const SAVE_ERROR = "Something went wrong while saving. Try again.";

function contractsPath(clientRelationshipId: string): string {
  return `/admin/relationships/${clientRelationshipId}/contracts`;
}

const TEMPLATES_PATH = "/admin/contracts/templates";

// Templates are global (Unit 17, data change 1): no template action takes a
// relationship. Only generation does, because a contract belongs to a client.
function templatePath(templateId: string): string {
  return `${TEMPLATES_PATH}/${templateId}`;
}

/**
 * The snapshot a new draft starts from when it copies a stored version.
 * Old text fee schedules are typed where that loses nothing
 * (`upgradeSnapshotFeeSchedules`); a snapshot that does not parse is copied
 * as it is, so the editor can show what is there.
 */
function draftSnapshotFrom(stored: unknown): Prisma.InputJsonValue {
  const parsed = parseTemplateSnapshot(stored);
  const snapshot = parsed.ok
    ? upgradeSnapshotFeeSchedules(parsed.snapshot)
    : (stored ?? EMPTY_SNAPSHOT);
  return snapshot as unknown as Prisma.InputJsonValue;
}

const EMPTY_SNAPSHOT: TemplateSnapshot = { blocks: [], variables: [] };

/**
 * A16: creates a template with its first draft version, blank or copied from
 * an existing template's version ("Start from"), and opens the editor.
 */
export async function createContractTemplateAction(
  _prevState: CreateTemplateFormState,
  formData: FormData,
): Promise<CreateTemplateFormState> {
  const name = String(formData.get("name") ?? "").trim();
  const startFrom = String(formData.get("startFrom") ?? "").trim();
  const values = { name, startFrom };

  const admin = await getAdminUser();
  if (!admin) {
    return { status: "error", values, errors: {}, formError: NOT_AUTHORIZED };
  }

  if (!name) {
    return {
      status: "error",
      values,
      errors: { name: "Template name is required." },
    };
  }
  if (name.length > 200) {
    return {
      status: "error",
      values,
      errors: { name: "Template name must be 200 characters or fewer." },
    };
  }

  let templateId: string | null;
  try {
    templateId = await prisma.$transaction(async (tx) => {
      let snapshot = EMPTY_SNAPSHOT as unknown as Prisma.InputJsonValue;
      if (startFrom) {
        // Any version of a template that is not archived may be copied. The
        // source is only read: a published version stays immutable.
        const source = await tx.contractTemplateVersion.findFirst({
          where: {
            id: startFrom,
            contractTemplate: { status: { not: "ARCHIVED" } },
          },
          select: { snapshot: true },
        });
        if (!source) return null;
        snapshot = draftSnapshotFrom(source.snapshot);
      }

      const template = await tx.contractTemplate.create({
        data: { name, status: "DRAFT" },
        select: { id: true },
      });
      await tx.contractTemplateVersion.create({
        data: {
          contractTemplateId: template.id,
          versionNumber: 1,
          snapshot,
          publishedAt: null,
        },
      });
      return template.id;
    });
  } catch (error: unknown) {
    console.error("Failed to create contract template", error);
    return { status: "error", values, errors: {}, formError: SAVE_ERROR };
  }

  if (!templateId) {
    return {
      status: "error",
      values: { name, startFrom: "" },
      errors: {},
      formError: "That template is no longer available. Choose another to start from.",
    };
  }

  revalidatePath(TEMPLATES_PATH);
  // Board A16: "Create and open editor".
  redirect(`${templatePath(templateId)}/edit`);
}

export async function saveContractTemplateDraftAction(
  templateId: string,
  _prevState: SaveDraftState,
  formData: FormData,
): Promise<SaveDraftState> {
  const admin = await getAdminUser();
  if (!admin) {
    return { status: "error", error: NOT_AUTHORIZED };
  }

  const expectedUpdatedAt = parseConcurrencyToken(formData.get("concurrencyToken"));
  if (!expectedUpdatedAt) {
    return { status: "error", error: STALE_TEMPLATE };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(String(formData.get("snapshot") ?? ""));
  } catch {
    return { status: "error", error: "Invalid snapshot data." };
  }

  const parsed = parseTemplateSnapshot(parsedJson);
  if (!parsed.ok) {
    return { status: "error", error: parsed.error };
  }

  let result: Awaited<ReturnType<typeof saveContractTemplateDraftSnapshot>>;
  try {
    result = await saveContractTemplateDraftSnapshot(
      templateId,
      parsed.snapshot,
      expectedUpdatedAt,
    );
  } catch (error: unknown) {
    console.error("Failed to save draft", error);
    return { status: "error", error: SAVE_ERROR };
  }

  if (result.status === "stale") {
    return { status: "error", error: STALE_TEMPLATE };
  }
  if (result.status === "draft-missing") {
    return {
      status: "error",
      error: "No draft version found. The template may have been published.",
    };
  }

  revalidatePath(templatePath(templateId));

  // A18 "Publish vN": the draft is saved first, so what is published is what
  // is on screen. A refusal keeps the save and reports the reasons.
  if (formData.get("intent") === "publish") {
    let published: PublishTemplateResult;
    try {
      published = await publishContractTemplateVersion(templateId);
    } catch (error: unknown) {
      console.error("Failed to publish version", error);
      return {
        status: "error",
        error: SAVE_ERROR,
        concurrencyToken: result.concurrencyToken,
      };
    }
    if (published.status !== "published") {
      return {
        status: "error",
        concurrencyToken: result.concurrencyToken,
        ...publishRefusal(published),
      };
    }
    revalidatePath(TEMPLATES_PATH);
    redirect(templatePath(templateId));
  }

  return { status: "idle", concurrencyToken: result.concurrencyToken };
}

/** Why a publish did not happen, as form state. */
function publishRefusal(
  result: Exclude<PublishTemplateResult, { status: "published" }>,
): { error?: string; publishBlockers?: string[] } {
  switch (result.status) {
    case "not-draft":
      return { error: "Only a draft template can be published." };
    case "no-draft-version":
      return { error: "No unpublished draft version found." };
    case "blocked":
      return { publishBlockers: result.reasons };
  }
}

const STALE_TEMPLATE =
  "This template changed after you opened it. Reloading discards your unsaved edits here, so copy anything you need, then reload and save again.";

/** Reads an ISO timestamp concurrency token from a form field. */
function parseConcurrencyToken(value: FormDataEntryValue | null): Date | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export interface PublishVersionState {
  status: "idle" | "error";
  error?: string;
  /** The reasons for "Can’t publish yet", when the draft was refused. */
  publishBlockers?: string[];
}

/**
 * Publishes a template's draft version. Publishing goes through
 * `publishContractTemplateVersion` only: one transaction, DRAFT templates
 * only (an archived template is never republished), content checked.
 */
export async function publishContractTemplateVersionAction(
  templateId: string,
  _prevState: PublishVersionState,
  _formData: FormData,
): Promise<PublishVersionState> {
  const admin = await getAdminUser();
  if (!admin) {
    return { status: "error", error: NOT_AUTHORIZED };
  }

  let result: PublishTemplateResult;
  try {
    result = await publishContractTemplateVersion(templateId);
  } catch (error: unknown) {
    console.error("Failed to publish version", error);
    return { status: "error", error: SAVE_ERROR };
  }
  if (result.status !== "published") {
    return { status: "error", ...publishRefusal(result) };
  }

  revalidatePath(TEMPLATES_PATH);
  revalidatePath(templatePath(templateId));
  return { status: "idle" };
}

export interface ArchiveTemplateState {
  status: "idle" | "error";
  error?: string;
}

export async function archiveContractTemplateAction(
  templateId: string,
  _prevState: ArchiveTemplateState,
  _formData: FormData,
): Promise<ArchiveTemplateState> {
  const admin = await getAdminUser();
  if (!admin) {
    return { status: "error", error: NOT_AUTHORIZED };
  }

  try {
    const result = await prisma.contractTemplate.updateMany({
      where: {
        id: templateId,
        status: { not: "ARCHIVED" },
      },
      data: { status: "ARCHIVED" },
    });

    if (result.count === 0) {
      return {
        status: "error",
        error: "That template was already archived or does not exist.",
      };
    }
  } catch (error: unknown) {
    console.error("Failed to archive template", error);
    return { status: "error", error: SAVE_ERROR };
  }

  revalidatePath(TEMPLATES_PATH);
  revalidatePath(templatePath(templateId));
  return { status: "idle" };
}

/**
 * Starts a new draft version after a template has been published.
 * Copies snapshot/blocks/variables from the last published version as a
 * starting point, sets the template status back to DRAFT, and redirects to
 * the template detail page so the editor can be opened.
 */
export async function startNewDraftVersionAction(
  templateId: string,
  _formData: FormData,
): Promise<void> {
  const admin = await getAdminUser();
  if (!admin) return;

  try {
    await prisma.$transaction(async (tx) => {
      const template = await tx.contractTemplate.findFirst({
        where: { id: templateId },
        select: { id: true, status: true },
      });

      if (!template || template.status !== "PUBLISHED") return;

      // Check there is no existing unpublished draft already.
      const existingDraft = await tx.contractTemplateVersion.findFirst({
        where: { contractTemplateId: templateId, publishedAt: null },
        select: { id: true },
      });
      if (existingDraft) return;

      // Find the highest version number and copy the last published version.
      const lastPublished = await tx.contractTemplateVersion.findFirst({
        where: {
          contractTemplateId: templateId,
          publishedAt: { not: null },
        },
        orderBy: { versionNumber: "desc" },
        select: {
          versionNumber: true,
          snapshot: true,
          blocks: true,
          variables: true,
        },
      });

      const nextVersion = (lastPublished?.versionNumber ?? 0) + 1;

      await tx.contractTemplateVersion.create({
        data: {
          contractTemplateId: templateId,
          versionNumber: nextVersion,
          // Typed fee amounts where the old text converts losslessly.
          snapshot: lastPublished?.snapshot !== null && lastPublished?.snapshot !== undefined
            ? draftSnapshotFrom(lastPublished.snapshot)
            : undefined,
          blocks: lastPublished?.blocks !== null && lastPublished?.blocks !== undefined
            ? (lastPublished.blocks as Prisma.InputJsonValue)
            : undefined,
          variables: lastPublished?.variables !== null && lastPublished?.variables !== undefined
            ? (lastPublished.variables as Prisma.InputJsonValue)
            : undefined,
          publishedAt: null,
        },
      });

      await tx.contractTemplate.update({
        where: { id: templateId },
        data: { status: "DRAFT" },
      });
    });
  } catch (error: unknown) {
    console.error("Failed to start new draft version", error);
    return;
  }

  revalidatePath(TEMPLATES_PATH);
  revalidatePath(templatePath(templateId));
}

/**
 * Generates a contract for a relationship from a published version of a
 * global template. The form names the version (and may name its template)
 * and may give the contract its own title; a blank title takes the
 * template's name. A `Contract` row is created only after the PDF is
 * rendered and stored in private S3; every failure before that returns an
 * error state for the generate page instead. Success returns the new
 * contract so the page can show it inline (A19).
 */
export async function createContractFormAction(
  clientRelationshipId: string,
  _prevState: GenerateContractState,
  formData: FormData,
): Promise<GenerateContractState> {
  const templateId = String(formData.get("templateId") ?? "").trim();
  const versionId = String(formData.get("versionId") ?? "").trim();
  const signerEmail = String(formData.get("signerEmail") ?? "")
    .trim()
    .toLowerCase();

  // What was typed into the variable fields ("var_" prefix), echoed back to
  // the form on an error. Never stored: `fieldValues` below is.
  const fields: Record<string, string> = Object.fromEntries(
    [...formData.entries()].flatMap(([key, value]): [string, string][] =>
      key.startsWith("var_") && typeof value === "string"
        ? [[key.slice(4), value.trim()]]
        : [],
    ),
  );
  // A19: the contract's own title. Blank means "use the template's name".
  const titleInput = String(formData.get("title") ?? "").trim();
  const values = { versionId, signerEmail, title: titleInput, fields };
  const fail = (error: string): GenerateContractState => ({
    status: "error",
    error,
    values,
  });

  const admin = await getAdminUser();
  if (!admin) return fail(NOT_AUTHORIZED);

  if (!versionId) return fail("Choose a published template version.");
  if (!signerEmail) return fail("Signer email is required.");
  if (!isValidEmail(signerEmail)) return fail("Enter a valid signer email.");
  if (titleInput.length > CONTRACT_TITLE_MAX_LENGTH) {
    return fail(
      `Contract title must be ${CONTRACT_TITLE_MAX_LENGTH} characters or fewer.`,
    );
  }

  let version: {
    snapshot: unknown;
    versionNumber: number;
    contractTemplate: { name: string };
  } | null;
  try {
    // The template scope used to prove the relationship existed; check it
    // directly now, before any PDF is rendered or stored.
    const relationship = await prisma.clientRelationship.findUnique({
      where: { id: clientRelationshipId },
      select: { id: true },
    });
    if (!relationship) return fail("That relationship no longer exists.");

    version = await prisma.contractTemplateVersion.findFirst({
      where: {
        id: versionId,
        ...(templateId
          ? ({
              contractTemplateId: templateId,
            } satisfies Prisma.ContractTemplateVersionWhereInput)
          : {}),
        publishedAt: { not: null },
        contractTemplate: { status: { not: "ARCHIVED" } },
      },
      select: {
        snapshot: true,
        versionNumber: true,
        contractTemplate: { select: { name: true } },
      },
    });
  } catch (error: unknown) {
    console.error("Failed to load template version", error);
    return fail(SAVE_ERROR);
  }
  if (!version) {
    return fail("That template version is not published, or its template is archived.");
  }

  const parsed = parseTemplateSnapshot(version.snapshot);
  if (!parsed.ok) {
    return fail(`This template version cannot be used: ${parsed.error}`);
  }
  const snapshot = parsed.snapshot;

  // The contract keeps the version's own variables and nothing else: a posted
  // field the version does not define is dropped. Read by own key only.
  const typed = new Map(
    snapshot.variables.flatMap(({ key }): [string, string][] =>
      Object.hasOwn(fields, key) ? [[key, fields[key]]] : [],
    ),
  );
  const fieldValues: Record<string, string> = Object.fromEntries(typed);
  const describe = (variable: TemplateVariable) => variable.label || variable.key;

  const missingRequired = snapshot.variables
    .filter((variable) => variable.required && !typed.get(variable.key))
    .map(describe);
  if (missingRequired.length > 0) {
    return fail(`Fill in the required fields: ${missingRequired.join(", ")}.`);
  }
  const tooLong = snapshot.variables.find(
    (variable) => (typed.get(variable.key) ?? "").length > FIELD_VALUE_MAX_LENGTH,
  );
  if (tooLong) {
    return fail(
      `${describe(tooLong)} must be ${FIELD_VALUE_MAX_LENGTH.toLocaleString("en-US")} characters or fewer.`,
    );
  }

  if (!process.env.AWS_REGION?.trim() || !process.env.S3_PRIVATE_BUCKET?.trim()) {
    return fail(
      "PDF storage is not configured. Set AWS_REGION and S3_PRIVATE_BUCKET, then generate the contract again.",
    );
  }

  const title = titleInput || version.contractTemplate.name;

  let pdfBuffer: Buffer;
  try {
    pdfBuffer = await generateContractPdf({
      title,
      snapshot,
      fieldValues,
      signerEmail,
    });
  } catch (error: unknown) {
    console.error("Contract PDF render failed", error);
    return fail("The contract PDF could not be generated. No contract was created.");
  }

  let stored: { bucket: string; key: string };
  try {
    stored = await uploadToPrivateS3(
      `contracts/${clientRelationshipId}/${randomUUID()}.pdf`,
      pdfBuffer,
      "application/pdf",
    );
  } catch (error: unknown) {
    console.error("Contract PDF upload failed", error);
    return fail(
      "The contract PDF could not be stored in S3. Check the bucket and AWS credentials. No contract was created.",
    );
  }

  let contractId: string;
  try {
    const created = await prisma.contract.create({
      data: {
        clientRelationshipId,
        contractTemplateVersionId: versionId,
        title,
        signerEmail,
        fieldValues:
          Object.keys(fieldValues).length > 0 ? fieldValues : undefined,
        status: "DRAFT",
        s3Key: stored.key,
        s3Bucket: stored.bucket,
      },
      select: { id: true },
    });
    contractId = created.id;
  } catch (error: unknown) {
    console.error("Failed to create contract record", error);
    // The PDF belongs to no contract now; remove it rather than orphan it.
    await deleteFromPrivateS3(stored.key).catch((cleanupError: unknown) => {
      console.error("Failed to remove orphaned contract PDF", stored.key, cleanupError);
    });
    return fail(SAVE_ERROR);
  }

  revalidatePath(contractsPath(clientRelationshipId));
  revalidatePath("/admin/contracts");
  // A19 keeps the result on the page: the Generated panel offers the PDF and
  // Send to DocuSign without a trip to the contracts table.
  return {
    status: "generated",
    values,
    generated: { id: contractId, title, versionNumber: version.versionNumber },
  };
}

/**
 * Form-safe publish for `<form action={...}>` on the template page (A17),
 * where useActionState is not in play. The page shows "Can’t publish yet"
 * itself and disables the button, so a refusal here only happens on a stale
 * page; the refreshed page then shows why.
 */
export async function publishContractTemplateVersionFormAction(
  templateId: string,
  _formData: FormData,
): Promise<void> {
  const admin = await getAdminUser();
  if (!admin) return;

  try {
    await publishContractTemplateVersion(templateId);
  } catch (error: unknown) {
    console.error("Failed to publish template version", error);
    return;
  }

  revalidatePath(TEMPLATES_PATH);
  revalidatePath(templatePath(templateId));
}

export interface SendToDocuSignState {
  status: "idle" | "error" | "success";
  error?: string;
  /**
   * The send failed part-way, so DocuSign may or may not hold an envelope.
   * A19 shows "DocuSign didn’t confirm the envelope" with Check status.
   */
  unconfirmed?: boolean;
}

/**
 * Sends a generated contract PDF to DocuSign for signing. The claim and send
 * live in `sendContractToDocuSign`; this action checks the admin and the
 * configuration, then maps the result to a message.
 */
export async function sendContractToDocuSignAction(
  clientRelationshipId: string,
  contractId: string,
  _prevState: SendToDocuSignState,
  _formData: FormData,
): Promise<SendToDocuSignState> {
  const admin = await getAdminUser();
  if (!admin) return { status: "error", error: "Not authorized." };

  const adminEmail = process.env.DOCUSIGN_ADMIN_EMAIL?.trim() ?? "";
  const adminName = process.env.DOCUSIGN_ADMIN_NAME?.trim() || "Admin";
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/$/, "") ?? "";

  if (!adminEmail) {
    return { status: "error", error: "DOCUSIGN_ADMIN_EMAIL is not configured." };
  }
  if (!appUrl) {
    return { status: "error", error: "NEXT_PUBLIC_APP_URL is not configured." };
  }

  try {
    const result = await sendContractToDocuSign(clientRelationshipId, contractId, {
      createEnvelope: sendEnvelopeForSigning,
      getPdf: downloadFromPrivateS3,
      admin: { email: adminEmail, name: adminName },
      webhookUrl: `${appUrl}/api/webhooks/docusign`,
    });

    switch (result.status) {
      case "contract-missing":
        return { status: "error", error: "Contract not found." };
      case "already-sent":
        return { status: "error", error: "Contract has already been sent to DocuSign." };
      case "pdf-missing":
        return {
          status: "error",
          error:
            "No PDF on file. Check the AWS_REGION and S3_PRIVATE_BUCKET configuration and create the contract again.",
        };
      case "sent":
        break;
    }
  } catch (error: unknown) {
    // Message and DocuSign's error code only: docusign-esign errors can carry
    // the Authorization header.
    console.error("Failed to send contract to DocuSign", describeDocuSignError(error));
    // The contracts table shows the unresolved state too.
    revalidatePath(contractsPath(clientRelationshipId));
    return {
      status: "error",
      error: "Failed to send to DocuSign. Check server logs.",
      unconfirmed: true,
    };
  }

  revalidatePath(contractsPath(clientRelationshipId));
  return { status: "success" };
}

// ── Resend (Unit 17 R6) ──────────────────────────────────────────────────────

export interface ResendContractState {
  status: "idle" | "success" | "error";
  message?: string;
}

/**
 * Admin "Resend" for a contract out for signature: DocuSign sends the signing
 * email again through the existing envelope. At most once per 24 hours,
 * enforced in `lib/docusign/resend.ts` with an atomic claim before DocuSign
 * is called.
 */
export async function resendContractAction(
  clientRelationshipId: string,
  contractId: string,
  _prevState: ResendContractState,
  _formData: FormData,
): Promise<ResendContractState> {
  const admin = await getAdminUser();
  if (!admin) return { status: "error", message: NOT_AUTHORIZED };

  let result: Awaited<ReturnType<typeof resendContract>>;
  try {
    result = await resendContract(clientRelationshipId, contractId, { resendEnvelope });
  } catch (error: unknown) {
    // Message only: docusign-esign errors can carry the Authorization header.
    console.error(
      "Failed to resend a contract through DocuSign",
      error instanceof Error ? error.message : String(error),
    );
    return {
      status: "error",
      message: "Could not reach DocuSign, so nothing was sent. Try again.",
    };
  }

  switch (result.status) {
    case "contract-missing":
      return { status: "error", message: "Contract not found." };
    case "not-out-for-signature":
      return {
        status: "error",
        message: "Only a contract out for signature can be resent.",
      };
    case "cooling-down":
      return {
        status: "error",
        message: "Already resent in the last 24 hours. Try again tomorrow.",
      };
    case "resent":
      break;
  }

  revalidatePath("/admin");
  revalidatePath(`/admin/relationships/${clientRelationshipId}`);
  revalidatePath(contractsPath(clientRelationshipId));
  return { status: "success", message: "Resent through DocuSign." };
}

// ── DocuSign recovery and reconciliation (Unit 08) ───────────────────────────

/** State for the two recovery buttons on the admin contracts table. */
export interface DocuSignRecoveryState {
  status: "idle" | "success" | "error";
  message?: string;
}

/** Dependencies both recovery actions hand to `lib/docusign/recovery.ts`. */
function recoveryDependencies() {
  return {
    findEnvelopesForContract,
    getEnvelopeStatus,
    getClientSigner: getClientSignerState,
    completion: {
      downloadSignedPdf,
      uploadToPrivateS3,
    },
  };
}

/**
 * Reconciles a contract stuck on a pending DocuSign send claim.
 *
 * This never simply clears the claim: DocuSign is asked first, and the claim
 * is released only when the provider confirms no envelope was created. See
 * `lib/docusign/recovery.ts`.
 */
export async function recoverContractSendAction(
  clientRelationshipId: string,
  contractId: string,
  _prevState: DocuSignRecoveryState,
  _formData: FormData,
): Promise<DocuSignRecoveryState> {
  const admin = await getAdminUser();
  if (!admin) return { status: "error", message: NOT_AUTHORIZED };

  let result: Awaited<ReturnType<typeof recoverInterruptedSend>>;
  try {
    result = await recoverInterruptedSend(
      clientRelationshipId,
      contractId,
      recoveryDependencies(),
    );
  } catch (error: unknown) {
    // Message only: docusign-esign errors can carry the Authorization header.
    console.error(
      "Failed to recover a DocuSign send",
      error instanceof Error ? error.message : String(error),
    );
    return {
      status: "error",
      message:
        "Could not reach DocuSign, so the claim was left in place. Try again.",
    };
  }

  revalidatePath(contractsPath(clientRelationshipId));
  return recoverSendState(result);
}

function recoverSendState(
  result: Awaited<ReturnType<typeof recoverInterruptedSend>>,
): DocuSignRecoveryState {
  switch (result.status) {
    case "contract-missing":
      return { status: "error", message: "Contract not found." };
    case "not-pending":
      return {
        status: "success",
        message: "This contract is not waiting on a send. Nothing to recover.",
      };
    case "claim-active":
      return {
        status: "error",
        message:
          "A send started recently and may still be running. Wait a few minutes, then try again.",
      };
    case "envelope-adopted":
      return {
        status: "success",
        message: `DocuSign had created envelope ${result.envelopeId} (${result.docusignStatus}). The contract now points at it.`,
      };
    case "claim-released":
      return {
        status: "success",
        message:
          "DocuSign has no envelope for this contract, so the send was cleared. You can send it again.",
      };
    case "ambiguous":
      return {
        status: "error",
        message: `DocuSign reports ${result.envelopeIds.length} envelopes for this contract (${result.envelopeIds.join(", ")}). Void the extras in DocuSign, then try again.`,
      };
  }
}

/**
 * Pulls a contract's envelope status from DocuSign, for when Connect delivery
 * failed. A completed envelope still goes through signed-PDF archival, so a
 * contract never reads COMPLETE without its signed PDF stored.
 */
export async function reconcileContractStatusAction(
  clientRelationshipId: string,
  contractId: string,
  _prevState: DocuSignRecoveryState,
  _formData: FormData,
): Promise<DocuSignRecoveryState> {
  const admin = await getAdminUser();
  if (!admin) return { status: "error", message: NOT_AUTHORIZED };

  let result: Awaited<ReturnType<typeof reconcileContractStatus>>;
  try {
    result = await reconcileContractStatus(
      clientRelationshipId,
      contractId,
      recoveryDependencies(),
    );
  } catch (error: unknown) {
    console.error(
      "Failed to reconcile a contract against DocuSign",
      error instanceof Error ? error.message : String(error),
    );
    return {
      status: "error",
      message: "Could not reach DocuSign. Nothing was changed.",
    };
  }

  revalidatePath(contractsPath(clientRelationshipId));
  return reconcileStatusState(result);
}

function reconcileStatusState(
  result: Awaited<ReturnType<typeof reconcileContractStatus>>,
): DocuSignRecoveryState {
  switch (result.status) {
    case "contract-missing":
      return { status: "error", message: "Contract not found." };
    case "not-sent":
      return {
        status: "error",
        message: "This contract has not been sent to DocuSign yet.",
      };
    case "send-pending":
      return {
        status: "error",
        message: "A send is unresolved. Recover the send first.",
      };
    case "already-final":
      return {
        status: "success",
        message: `Already ${statusWords(result.contractStatus)}. Nothing changed.`,
      };
    case "updated":
      return {
        status: "success",
        message: `DocuSign reports "${result.docusignStatus}". Contract set to ${statusWords(result.contractStatus)}.`,
      };
    case "unmapped":
      return {
        status: "success",
        message: `DocuSign reports "${result.docusignStatus}", which does not change the contract status.`,
      };
    case "completed":
      return {
        status: "success",
        message: "Signed PDF archived and the contract is complete.",
      };
    case "archive-incomplete":
      return { status: "error", message: result.reason };
  }
}

/** A contract status in the admin's words, for a sentence. */
function statusWords(status: string): string {
  switch (status) {
    case "SENT_FOR_SIGNING":
      return "out for signature";
    case "CLIENT_SIGNED":
      return "client signed";
    case "COMPLETE":
      return "signed by both";
    case "VOIDED":
      return "voided";
    default:
      return status.toLowerCase();
  }
}

/**
 * A19 "Check status": after a send DocuSign did not confirm, asks DocuSign
 * what exists before anything is sent again. See `checkSendStatus`.
 */
export async function checkContractSendAction(
  clientRelationshipId: string,
  contractId: string,
  _prevState: DocuSignRecoveryState,
  _formData: FormData,
): Promise<DocuSignRecoveryState> {
  const admin = await getAdminUser();
  if (!admin) return { status: "error", message: NOT_AUTHORIZED };

  let result: Awaited<ReturnType<typeof checkSendStatus>>;
  try {
    result = await checkSendStatus(
      clientRelationshipId,
      contractId,
      recoveryDependencies(),
    );
  } catch (error: unknown) {
    // Message only: docusign-esign errors can carry the Authorization header.
    console.error(
      "Failed to check a DocuSign send",
      error instanceof Error ? error.message : String(error),
    );
    return {
      status: "error",
      message: "Could not reach DocuSign. Nothing was changed.",
    };
  }

  revalidatePath(contractsPath(clientRelationshipId));

  switch (result.kind) {
    case "contract-missing":
      return { status: "error", message: "Contract not found." };
    case "recovered":
      return recoverSendState(result.result);
    case "reconciled":
      return reconcileStatusState(result.result);
    case "adopted":
      return {
        status: "success",
        message: `DocuSign had created envelope ${result.envelopeId} (${result.docusignStatus}). The contract now points at it.`,
      };
    case "no-envelope":
      return {
        status: "success",
        message: "DocuSign has no envelope for this contract. You can send it again.",
      };
    case "ambiguous":
      return {
        status: "error",
        message: `DocuSign reports ${result.envelopeIds.length} envelopes for this contract (${result.envelopeIds.join(", ")}). Void the extras in DocuSign, then try again.`,
      };
  }
}
