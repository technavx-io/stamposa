-- Promo codes may grant a plan for life: a NULL free_months means "never expires".
-- Additive and backwards compatible: existing rows keep their month counts.
ALTER TABLE "promo_codes" ALTER COLUMN "free_months" DROP NOT NULL;
ALTER TABLE "promo_batches" ALTER COLUMN "free_months" DROP NOT NULL;
