-- The delivery code decides every dispute; repeated lost disputes suspend the account.
ALTER TABLE "users" ADD COLUMN "suspendedAt" TIMESTAMP(3);
ALTER TABLE "users" ADD COLUMN "suspendedReason" TEXT;
ALTER TABLE "users" ADD COLUMN "codeRuleAcceptedAt" TIMESTAMP(3);
ALTER TABLE "delivery_requests" ADD COLUMN "disputeLoserId" TEXT;
CREATE INDEX "delivery_requests_disputeLoserId_disputeResolvedAt_idx" ON "delivery_requests"("disputeLoserId", "disputeResolvedAt");
