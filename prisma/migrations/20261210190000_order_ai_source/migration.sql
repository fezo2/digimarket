-- The AI assistant whose answer brought the buyer (OpenAEO measurement).
ALTER TABLE "Order" ADD COLUMN IF NOT EXISTS "aiSource" TEXT;
