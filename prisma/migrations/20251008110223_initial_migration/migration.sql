/*
  Warnings:

  - You are about to drop the column `conditions` on the `badges` table. All the data in the column will be lost.
  - You are about to drop the column `progress` on the `user_badges` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "badges" DROP COLUMN "conditions",
ADD COLUMN     "criteria" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "image_url" VARCHAR(500);

-- AlterTable
ALTER TABLE "payment_requests" ADD COLUMN     "participant_id" INTEGER,
ALTER COLUMN "user_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "user_badges" DROP COLUMN "progress",
ADD COLUMN     "is_visible" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "progress_data" JSONB NOT NULL DEFAULT '{}';

-- CreateTable
CREATE TABLE "payment_participants" (
    "id" SERIAL NOT NULL,
    "firstname" VARCHAR(100) NOT NULL,
    "lastname" VARCHAR(100) NOT NULL,
    "phone" VARCHAR(20) NOT NULL,
    "email" VARCHAR(255),
    "country_id" INTEGER,
    "payment_method_id" INTEGER,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "legacy_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payment_participants_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "payment_participants_legacy_id_key" ON "payment_participants"("legacy_id");

-- CreateIndex
CREATE INDEX "payment_participants_phone_idx" ON "payment_participants"("phone");

-- CreateIndex
CREATE INDEX "payment_participants_email_idx" ON "payment_participants"("email");

-- CreateIndex
CREATE INDEX "payment_participants_country_id_idx" ON "payment_participants"("country_id");

-- CreateIndex
CREATE INDEX "payment_participants_payment_method_id_idx" ON "payment_participants"("payment_method_id");

-- CreateIndex
CREATE INDEX "payment_participants_is_active_idx" ON "payment_participants"("is_active");

-- CreateIndex
CREATE INDEX "payment_requests_participant_id_idx" ON "payment_requests"("participant_id");

-- AddForeignKey
ALTER TABLE "payment_participants" ADD CONSTRAINT "payment_participants_country_id_fkey" FOREIGN KEY ("country_id") REFERENCES "countries"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_participants" ADD CONSTRAINT "payment_participants_payment_method_id_fkey" FOREIGN KEY ("payment_method_id") REFERENCES "payment_methods"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_requests" ADD CONSTRAINT "payment_requests_participant_id_fkey" FOREIGN KEY ("participant_id") REFERENCES "payment_participants"("id") ON DELETE SET NULL ON UPDATE CASCADE;
