-- AppSumo lifetime-deal codes: single-use, stackable, never renew.
-- AlterEnum
ALTER TYPE "BillingInterval" ADD VALUE 'LIFETIME';

-- CreateTable
CREATE TABLE "lifetime_codes" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'APPSUMO',
    "batch" TEXT,
    "business_id" TEXT,
    "redeemed_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lifetime_codes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "lifetime_codes_code_key" ON "lifetime_codes"("code");

-- CreateIndex
CREATE INDEX "lifetime_codes_business_id_idx" ON "lifetime_codes"("business_id");

-- AddForeignKey
ALTER TABLE "lifetime_codes" ADD CONSTRAINT "lifetime_codes_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE SET NULL ON UPDATE CASCADE;
