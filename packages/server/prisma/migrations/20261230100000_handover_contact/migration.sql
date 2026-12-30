-- Someone other than the sender hands the parcel over (a seller, when the
-- buyer orders the delivery). They get the pickup code by e-mail / SMS and
-- need no account.
ALTER TABLE "delivery_requests" ADD COLUMN "handoverName" TEXT;
ALTER TABLE "delivery_requests" ADD COLUMN "handoverEmail" TEXT;
ALTER TABLE "delivery_requests" ADD COLUMN "handoverPhone" TEXT;
