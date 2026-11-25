-- Promo code batches: "multiple codes" mode. Additive only.
-- CreateTable
CREATE TABLE "promo_batches" (
    "id" TEXT NOT NULL,
    "label" VARCHAR(60) NOT NULL,
    "prefix" VARCHAR(12) NOT NULL,
    "tier" "PlanTier" NOT NULL,
    "free_months" INTEGER NOT NULL,
    "code_count" INTEGER NOT NULL,
    "expires_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "promo_batches_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "promo_codes" ADD COLUMN "batch_id" TEXT;

-- CreateIndex
CREATE INDEX "promo_codes_batch_id_idx" ON "promo_codes"("batch_id");

-- AddForeignKey
ALTER TABLE "promo_codes" ADD CONSTRAINT "promo_codes_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "promo_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
