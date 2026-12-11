ALTER TABLE "auth_sessions" ADD COLUMN "locked_at" timestamp (3) with time zone;--> statement-breakpoint
ALTER TABLE "auth_sessions" ADD COLUMN "unlock_failures" integer DEFAULT 0 NOT NULL;