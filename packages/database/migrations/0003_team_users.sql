ALTER TABLE `users` ADD `last_login_at` integer;--> statement-breakpoint
ALTER TABLE `memberships` ADD `active` integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `tenant_app_data` ADD `version` integer DEFAULT 0 NOT NULL;
