-- White-label: a per-business display name shown to customers instead of
-- "Stamposa" (card, join page, titles). Takes effect only when the plan
-- grants whiteLabel. Additive and nullable; existing rows are unaffected.
ALTER TABLE "businesses" ADD COLUMN "brand_name" TEXT;
