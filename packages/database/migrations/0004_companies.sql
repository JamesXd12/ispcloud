ALTER TABLE `users` ADD `platform_admin` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
UPDATE `users` SET `platform_admin` = 1 WHERE (SELECT COUNT(*) FROM `tenants`) = 1 AND `id` = (SELECT `user_id` FROM `memberships` WHERE `role` = 'owner' AND `active` = 1 ORDER BY `created_at` LIMIT 1);--> statement-breakpoint
CREATE UNIQUE INDEX `memberships_user_unique` ON `memberships` (`user_id`);
