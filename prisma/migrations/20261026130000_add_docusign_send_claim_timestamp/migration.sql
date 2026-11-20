-- Record when a DocuSign send claim was taken.
--
-- `docusignEnvelopeId` is set to 'pending:<uuid>' while an envelope is being
-- created, which stops two concurrent sends from both reaching DocuSign. That
-- marker had no timestamp, so a process that died between the claim and its
-- finalize left the contract reading as already sent with no way to tell a
-- live send from an abandoned one. This column makes claim age observable so
-- an admin recovery path can reconcile the contract against DocuSign.
--
-- Existing pending claims get the current time: their real age is unknown, and
-- dating them to now means recovery treats them as fresh and reconciles
-- against DocuSign rather than assuming the send never happened.
ALTER TABLE "contracts" ADD COLUMN     "docusignSendClaimedAt" TIMESTAMP(3);

UPDATE "contracts"
SET "docusignSendClaimedAt" = CURRENT_TIMESTAMP
WHERE "docusignEnvelopeId" LIKE 'pending:%';
