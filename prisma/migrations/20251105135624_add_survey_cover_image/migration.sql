-- AlterTable
ALTER TABLE "surveys" ADD COLUMN     "cover_image_metadata" JSONB DEFAULT '{}',
ADD COLUMN     "cover_image_public_id" VARCHAR(255),
ADD COLUMN     "cover_image_url" VARCHAR(500);
