-- Separate the generated and signed contract PDF references.
--
-- Before this migration a single (s3Key, s3Bucket) pair held whichever PDF was
-- written most recently. Signed-PDF archival overwrote the pair, so the
-- database reference to the generated PDF was lost even though the object
-- stayed in S3. From here, s3Key/s3Bucket mean the generated PDF and
-- signedS3Key/signedS3Bucket mean the archived signed PDF.

-- AlterTable
ALTER TABLE "contracts" ADD COLUMN     "signedS3Bucket" TEXT,
ADD COLUMN     "signedS3Key" TEXT;

-- Move already-archived signed references into the new columns.
--
-- Archival wrote keys shaped 'contracts/<relationshipId>/signed-<envelopeId>.pdf',
-- which is how a signed reference is told apart from a generated one. The
-- generated key these rows used to hold was overwritten and is not recoverable
-- from the database, so s3Key is cleared rather than left pointing at the
-- signed object: a reference under the wrong name is worse than a null one.
-- The signed S3 objects themselves are untouched, and any orphaned generated
-- object stays in the bucket.
UPDATE "contracts"
SET "signedS3Key" = "s3Key",
    "signedS3Bucket" = "s3Bucket",
    "s3Key" = NULL,
    "s3Bucket" = NULL
WHERE "s3Key" LIKE 'contracts/%/signed-%.pdf';
