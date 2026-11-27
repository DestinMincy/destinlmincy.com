"use server";

import { clerkClient } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getAdminUser } from "@/lib/auth/require-admin";
import { isPrismaError } from "@/lib/client-work/prisma-errors";
import { prisma } from "@/lib/db/client";
import type { Prisma } from "@/lib/generated/prisma/client";
import type {
  AttachClientUserFormState,
  RelationshipFormState,
  SimpleActionState,
} from "@/lib/relationships/types";
import {
  isLifecycleValue,
  isValidEmail,
  parseRelationshipForm,
  slugifyRelationshipName,
  SLUG_MAX_LENGTH,
} from "@/lib/relationships/validation";

const NOT_AUTHORIZED = "You are not authorized to do that.";
const RELATIONSHIPS_PATH = "/admin/relationships";
const MAX_EMAIL_LENGTH = 254;
const MAX_SLUG_ATTEMPTS = 3;
const RELATIONSHIP_MISSING = "That relationship no longer exists.";
const ALREADY_ATTACHED =
  "That person is already attached to this relationship.";

function relationshipPath(id: string): string {
  return `${RELATIONSHIPS_PATH}/${id}`;
}

type RelationshipFormValues = ReturnType<typeof parseRelationshipForm>["values"];
type RelationshipWritableFields = Pick<
  Prisma.ClientRelationshipCreateInput,
  | "name"
  | "lifecycle"
  | "legalName"
  | "primaryContactName"
  | "primaryContactEmail"
  | "primaryContactPhone"
  | "summary"
>;

function relationshipDataFromValues(
  values: RelationshipFormValues,
): RelationshipWritableFields {
  return {
    name: values.name,
    lifecycle: values.lifecycle,
    legalName: values.legalName || null,
    primaryContactName: values.primaryContactName || null,
    primaryContactEmail: values.primaryContactEmail || null,
    primaryContactPhone: values.primaryContactPhone || null,
    summary: values.summary || null,
  };
}

/**
 * Picks a slug that is not already taken, appending a numeric suffix
 * when the base candidate collides with existing relationships.
 *
 * Candidate lookup is intentionally field-exact: near SLUG_MAX_LENGTH,
 * truncating the suffix can change the prefix, so candidate uniqueness
 * must be proven by the exact string rather than a broad startsWith query.
 */
async function resolveUniqueSlug(name: string): Promise<string> {
  const base = slugifyRelationshipName(name);
  const candidates = [base];

  for (let suffix = 2; suffix <= 100; suffix += 1) {
    const suffixText = `-${suffix}`;
    candidates.push(
      `${base.slice(0, SLUG_MAX_LENGTH - suffixText.length)}${suffixText}`,
    );
  }

  const rows = await prisma.clientRelationship.findMany({
    where: { slug: { in: candidates } },
    select: { slug: true },
  });
  const taken = new Set(rows.map((row) => row.slug));
  const free = candidates.find((candidate) => !taken.has(candidate));

  if (!free) {
    throw new Error("Could not resolve a unique slug");
  }
  return free;
}

export async function createRelationshipAction(
  _prevState: RelationshipFormState,
  formData: FormData,
): Promise<RelationshipFormState> {
  const admin = await getAdminUser();
  const { values, errors } = parseRelationshipForm(formData);

  if (!admin) {
    return { status: "error", values, errors: {}, formError: NOT_AUTHORIZED };
  }

  if (Object.keys(errors).length > 0) {
    return { status: "error", values, errors };
  }

  let createdId: string | null = null;

  for (let attempt = 1; attempt <= MAX_SLUG_ATTEMPTS; attempt += 1) {
    try {
      const created = await prisma.clientRelationship.create({
        data: {
          ...relationshipDataFromValues(values),
          slug: await resolveUniqueSlug(values.name),
        },
        select: { id: true },
      });
      createdId = created.id;
      break;
    } catch (error: unknown) {
      // A concurrent create can claim the candidate slug between the
      // uniqueness read and this insert. Re-resolving against fresh
      // data on the next attempt absorbs the collision without making
      // the user retry manually. The slug is the only unique value this
      // insert sets, so any unique violation is a slug collision.
      if (isPrismaError(error, "P2002") && attempt < MAX_SLUG_ATTEMPTS) {
        continue;
      }
      console.error("Failed to create client relationship", error);
      return {
        status: "error",
        values,
        errors: {},
        formError: "Something went wrong while saving. Try again.",
      };
    }
  }

  if (createdId === null) {
    return {
      status: "error",
      values,
      errors: {},
      formError: "Something went wrong while saving. Try again.",
    };
  }

  // Invite the primary contact straight away (owner decision, 2026-11-26).
  // The relationship is already saved, so a failed invite never fails the
  // create: the Overview says so and the Portal access form can retry.
  let inviteFailed = false;
  const contactEmail = values.primaryContactEmail.trim().toLowerCase();
  if (contactEmail) {
    try {
      const added = await addClientUserByEmail(createdId, contactEmail);
      inviteFailed = added.status === "error";
    } catch (error: unknown) {
      console.error(
        "Failed to invite the primary contact",
        error instanceof Error ? error.message : String(error),
      );
      inviteFailed = true;
    }
  }

  revalidatePath(RELATIONSHIPS_PATH);
  redirect(`${relationshipPath(createdId)}${inviteFailed ? "?invite=failed" : ""}`);
}

export async function updateRelationshipAction(
  relationshipId: string,
  _prevState: RelationshipFormState,
  formData: FormData,
): Promise<RelationshipFormState> {
  const admin = await getAdminUser();
  const { values, errors } = parseRelationshipForm(formData);

  if (!admin) {
    return { status: "error", values, errors: {}, formError: NOT_AUTHORIZED };
  }

  if (Object.keys(errors).length > 0) {
    return { status: "error", values, errors };
  }

  try {
    await prisma.clientRelationship.update({
      where: { id: relationshipId },
      data: relationshipDataFromValues(values),
      select: { id: true },
    });
  } catch (error: unknown) {
    if (isPrismaError(error, "P2025")) {
      return {
        status: "error",
        values,
        errors: {},
        formError: RELATIONSHIP_MISSING,
      };
    }
    console.error("Failed to update client relationship", error);
    return {
      status: "error",
      values,
      errors: {},
      formError: "Something went wrong while saving. Try again.",
    };
  }

  revalidatePath(RELATIONSHIPS_PATH);
  revalidatePath(relationshipPath(relationshipId));
  redirect(relationshipPath(relationshipId));
}

export async function updateLifecycleAction(
  relationshipId: string,
  _prevState: SimpleActionState,
  formData: FormData,
): Promise<SimpleActionState> {
  const admin = await getAdminUser();

  if (!admin) {
    return { status: "error", error: NOT_AUTHORIZED };
  }

  const rawLifecycle = formData.get("lifecycle");
  const lifecycle = typeof rawLifecycle === "string" ? rawLifecycle.trim() : "";

  if (!isLifecycleValue(lifecycle)) {
    return { status: "error", error: "Pick a lifecycle state from the list." };
  }

  try {
    await prisma.clientRelationship.update({
      where: { id: relationshipId },
      data: { lifecycle },
      select: { id: true },
    });
  } catch (error: unknown) {
    if (isPrismaError(error, "P2025")) {
      return {
        status: "error",
        lifecycle,
        error: RELATIONSHIP_MISSING,
      };
    }
    console.error("Failed to update relationship lifecycle", error);
    return {
      status: "error",
      lifecycle,
      error: "Something went wrong while saving. Try again.",
    };
  }

  revalidatePath(RELATIONSHIPS_PATH);
  revalidatePath(relationshipPath(relationshipId));
  return { status: "idle" };
}

export async function attachClientUserAction(
  relationshipId: string,
  _prevState: AttachClientUserFormState,
  formData: FormData,
): Promise<AttachClientUserFormState> {
  const admin = await getAdminUser();
  const rawEmail = formData.get("email");
  const email =
    typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : "";

  if (!admin) {
    return { status: "error", email, errors: {}, formError: NOT_AUTHORIZED };
  }

  return addClientUserByEmail(relationshipId, email);
}

/**
 * Gives a person portal access to a relationship: attaches their existing
 * Clerk account, or invites the email when there is none. Shared by the
 * Portal access form and relationship creation (the primary contact is
 * invited on create). Callers check the admin first.
 */
async function addClientUserByEmail(
  relationshipId: string,
  email: string,
): Promise<AttachClientUserFormState> {
  if (!email) {
    return {
      status: "error",
      email,
      errors: { email: "Email is required." },
    };
  }

  if (email.length > MAX_EMAIL_LENGTH || !isValidEmail(email)) {
    return {
      status: "error",
      email,
      errors: { email: "Enter a valid email address." },
    };
  }

  let clerkUserId: string;
  let clerkUserName: string | null;
  let clerkUserEmails: string[];

  try {
    const client = await clerkClient();
    const { data: candidates } = await client.users.getUserList({
      emailAddress: [email],
    });
    const match = candidates.find((candidate) =>
      candidate.emailAddresses.some(
        (address) =>
          address.emailAddress.toLowerCase() === email &&
          address.verification?.status === "verified",
      ),
    );

    if (!match) {
      // No account yet: invite them (Unit 17, owner decision). Clerk emails
      // the invitation; the INVITED row is linked on their first sign-in
      // with this verified email (lib/auth/client-membership.ts).
      return inviteClientUser(relationshipId, email);
    }

    clerkUserId = match.id;
    clerkUserEmails = match.emailAddresses
      .filter((address) => address.verification?.status === "verified")
      .map((address) => address.emailAddress.toLowerCase());
    clerkUserName =
      [match.firstName, match.lastName].filter(Boolean).join(" ") || null;
  } catch (error: unknown) {
    console.error("Failed to look up Clerk user by email", error);
    return {
      status: "error",
      email,
      errors: {},
      formError: "Could not reach the account service. Try again in a moment.",
    };
  }

  let existing: { id: string; status: string } | null = null;

  try {
    existing = await prisma.clientUser.findUnique({
      where: {
        clientRelationshipId_clerkUserId: {
          clientRelationshipId: relationshipId,
          clerkUserId,
        },
      },
      select: { id: true, status: true },
    });
  } catch (error: unknown) {
    console.error("Failed to check client user membership", error);
    return {
      status: "error",
      email,
      errors: {},
      formError: "Something went wrong while saving. Try again.",
    };
  }

  if (existing?.status === "ACTIVE") {
    return {
      status: "error",
      email,
      errors: { email: ALREADY_ATTACHED },
    };
  }

  // A leftover invitation for this person must not outlive the attach: the
  // claim on their next portal request would otherwise find it and could
  // undo a later removal. It is retired first, in the same transaction, so
  // the attach and a concurrent claim take the invite's row lock in the same
  // order.
  const retireInvites = prisma.clientUser.updateMany({
    where: {
      clientRelationshipId: relationshipId,
      status: "INVITED",
      email: { in: clerkUserEmails },
    },
    data: { status: "REMOVED" },
  });

  try {
    await prisma.$transaction([
      retireInvites,
      existing
        ? prisma.clientUser.update({
            where: { id: existing.id },
            data: { status: "ACTIVE", email, name: clerkUserName },
            select: { id: true },
          })
        : prisma.clientUser.create({
            data: {
              clientRelationshipId: relationshipId,
              clerkUserId,
              email,
              name: clerkUserName,
              status: "ACTIVE",
            },
            select: { id: true },
          }),
    ]);
  } catch (error: unknown) {
    // A concurrent attach can win the race between the findUnique check
    // and this create, so the compound unique violation means the person
    // is already attached rather than a generic failure. It is the only
    // unique constraint these writes can hit.
    if (isPrismaError(error, "P2002")) {
      return {
        status: "error",
        email,
        errors: { email: ALREADY_ATTACHED },
      };
    }
    // The relationship foreign key is what proves the relationship exists.
    if (isPrismaError(error, "P2003")) {
      return {
        status: "error",
        email,
        errors: {},
        formError: RELATIONSHIP_MISSING,
      };
    }
    console.error("Failed to attach client user", error);
    return {
      status: "error",
      email,
      errors: {},
      formError: "Something went wrong while saving. Try again.",
    };
  }

  revalidatePath(RELATIONSHIPS_PATH);
  revalidatePath(relationshipPath(relationshipId));
  return { status: "idle", email: "", errors: {} };
}

async function inviteClientUser(
  relationshipId: string,
  email: string,
): Promise<AttachClientUserFormState> {
  // One read answers both questions before Clerk emails anyone: does the
  // relationship exist, and is this email already invited to it.
  const relationship = await prisma.clientRelationship.findUnique({
    where: { id: relationshipId },
    select: {
      users: { where: { email, status: "INVITED" }, select: { id: true }, take: 1 },
    },
  });
  if (!relationship) {
    return { status: "error", email, errors: {}, formError: RELATIONSHIP_MISSING };
  }
  if (relationship.users.length > 0) {
    return { status: "error", email, errors: { email: "That email already has an invitation." } };
  }

  let client: Awaited<ReturnType<typeof clerkClient>>;
  let invitationId: string;
  try {
    client = await clerkClient();
    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";
    const invitation = await client.invitations.createInvitation({
      emailAddress: email,
      redirectUrl: appUrl ? new URL("/sign-up", appUrl).toString() : undefined,
      notify: true,
      ignoreExisting: true,
    });
    invitationId = invitation.id;
  } catch (error: unknown) {
    console.error(
      "Failed to create Clerk invitation",
      error instanceof Error ? error.message : String(error),
    );
    return {
      status: "error",
      email,
      errors: {},
      formError: "Could not send the invitation. Try again in a moment.",
    };
  }

  try {
    await prisma.clientUser.create({
      data: {
        clientRelationshipId: relationshipId,
        email,
        status: "INVITED",
        invitedAt: new Date(),
        clerkInvitationId: invitationId,
      },
      select: { id: true },
    });
  } catch (error: unknown) {
    // Clerk has already emailed the invitation and no row tracks it, so it
    // is revoked (best effort): the link stops working and a retry sends a
    // fresh one.
    try {
      await client.invitations.revokeInvitation(invitationId);
    } catch (revokeError: unknown) {
      console.error(
        "Failed to revoke untracked Clerk invitation",
        revokeError instanceof Error ? revokeError.message : String(revokeError),
      );
    }
    // The one-open-invite index: a concurrent invite for this email won.
    if (isPrismaError(error, "P2002")) {
      return { status: "error", email, errors: { email: "That email already has an invitation." } };
    }
    console.error("Failed to record client user invitation", error);
    return {
      status: "error",
      email,
      errors: {},
      formError: "Something went wrong while saving. Try again.",
    };
  }

  revalidatePath(RELATIONSHIPS_PATH);
  revalidatePath(relationshipPath(relationshipId));
  return { status: "idle", email: "", errors: {} };
}

export async function removeClientUserAction(
  relationshipId: string,
  clientUserId: string,
  _prevState: SimpleActionState,
): Promise<SimpleActionState> {
  const admin = await getAdminUser();

  if (!admin) {
    return { status: "error", error: NOT_AUTHORIZED };
  }

  // An invited person who never signed up: revoke the Clerk invitation too,
  // so the emailed link stops working (best effort; the row is retired anyway).
  const invited = await prisma.clientUser
    .findFirst({
      where: { id: clientUserId, clientRelationshipId: relationshipId, status: "INVITED" },
      select: { clerkInvitationId: true },
    })
    .catch(() => null);
  if (invited?.clerkInvitationId) {
    try {
      const client = await clerkClient();
      await client.invitations.revokeInvitation(invited.clerkInvitationId);
    } catch (error: unknown) {
      console.error(
        "Failed to revoke Clerk invitation",
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  let count = 0;

  try {
    const result = await prisma.clientUser.updateMany({
      where: {
        id: clientUserId,
        clientRelationshipId: relationshipId,
        status: { in: ["ACTIVE", "INVITED"] },
      },
      data: { status: "REMOVED" },
    });

    count = result.count;
  } catch (error: unknown) {
    console.error("Failed to remove client user", error);
    return {
      status: "error",
      error: "Something went wrong while saving. Try again.",
    };
  }

  if (count === 0) {
    return {
      status: "error",
      error: "That membership was already removed or does not exist.",
    };
  }

  revalidatePath(RELATIONSHIPS_PATH);
  revalidatePath(relationshipPath(relationshipId));
  return { status: "idle" };
}
