ALTER TABLE `auth_sessions` ADD `locked_at` integer;--> statement-breakpoint
ALTER TABLE `auth_sessions` ADD `unlock_failures` integer DEFAULT 0 NOT NULL;