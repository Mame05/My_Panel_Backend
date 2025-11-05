-- AlterTable
ALTER TABLE "users" ADD COLUMN     "avatar_metadata" JSONB DEFAULT '{}',
ADD COLUMN     "avatar_public_id" VARCHAR(255),
ADD COLUMN     "avatar_url" VARCHAR(500);
