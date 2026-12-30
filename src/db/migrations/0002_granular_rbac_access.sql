ALTER TYPE "public"."admin_role" ADD VALUE 'manager' BEFORE 'editor';--> statement-breakpoint
ALTER TYPE "public"."admin_role" ADD VALUE 'developer' BEFORE 'editor';--> statement-breakpoint
ALTER TABLE "admin_users" ADD COLUMN "permissions" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "admin_users" ADD COLUMN "must_change_password" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "admin_users" ADD COLUMN "created_by" uuid;