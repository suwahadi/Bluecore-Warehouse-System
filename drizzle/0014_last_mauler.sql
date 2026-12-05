CREATE TABLE `announcement_producers` (
	`announcement_id` char(36) NOT NULL,
	`producer_id` char(36) NOT NULL,
	CONSTRAINT `announcement_producers_announcement_id_producer_id_pk` PRIMARY KEY(`announcement_id`,`producer_id`)
);
--> statement-breakpoint
CREATE TABLE `announcements` (
	`id` char(36) NOT NULL,
	`audience` enum('admin','staff') NOT NULL,
	`text` varchar(300) NOT NULL,
	`until` date NOT NULL,
	`created_by` char(36) NOT NULL,
	`created_at` datetime(3) NOT NULL,
	`deleted_by` char(36),
	`deleted_at` datetime(3),
	CONSTRAINT `announcements_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `announcement_producers` ADD CONSTRAINT `announcement_producers_announcement_id_announcements_id_fk` FOREIGN KEY (`announcement_id`) REFERENCES `announcements`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `announcement_producers` ADD CONSTRAINT `announcement_producers_producer_id_producers_id_fk` FOREIGN KEY (`producer_id`) REFERENCES `producers`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `announcements` ADD CONSTRAINT `announcements_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `announcements` ADD CONSTRAINT `announcements_deleted_by_users_id_fk` FOREIGN KEY (`deleted_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `announcement_producers_producer_idx` ON `announcement_producers` (`producer_id`);--> statement-breakpoint
CREATE INDEX `announcements_created_by_idx` ON `announcements` (`created_by`);