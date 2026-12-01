CREATE TABLE `audit_events` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`occurred_at` datetime(3) NOT NULL,
	`action` varchar(64) NOT NULL,
	`outcome` enum('success','denied','failed') NOT NULL,
	`actor_user_id` char(36),
	`actor_session_id` char(36),
	`target_type` varchar(32),
	`target_id` varchar(64),
	`reason` text,
	`before` json,
	`after` json,
	`ip` varchar(45),
	`user_agent` varchar(255),
	`request_id` char(36),
	CONSTRAINT `audit_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `producers` (
	`id` char(36) NOT NULL,
	`code` varchar(8) NOT NULL,
	`name` varchar(80) NOT NULL,
	`status` enum('active','inactive') NOT NULL DEFAULT 'active',
	`version` int NOT NULL DEFAULT 1,
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `producers_id` PRIMARY KEY(`id`),
	CONSTRAINT `producers_code_unique` UNIQUE(`code`)
);
--> statement-breakpoint
CREATE TABLE `rate_limits` (
	`bucket_key` varchar(160) NOT NULL,
	`window_start` datetime(3) NOT NULL,
	`count` int NOT NULL,
	CONSTRAINT `rate_limits_bucket_key` PRIMARY KEY(`bucket_key`)
);
--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` char(36) NOT NULL,
	`token_hash` char(64) NOT NULL,
	`user_id` char(36) NOT NULL,
	`role` enum('superadmin','admin','staff') NOT NULL,
	`station_id` char(36),
	`created_at` datetime(3) NOT NULL,
	`last_seen_at` datetime(3) NOT NULL,
	`idle_expires_at` datetime(3) NOT NULL,
	`absolute_expires_at` datetime(3) NOT NULL,
	`step_up_until` datetime(3),
	`revoked_at` datetime(3),
	`revoked_reason` varchar(200),
	`ip` varchar(45) NOT NULL,
	`user_agent` varchar(255) NOT NULL,
	CONSTRAINT `sessions_id` PRIMARY KEY(`id`),
	CONSTRAINT `sessions_token_hash_unique` UNIQUE(`token_hash`)
);
--> statement-breakpoint
CREATE TABLE `stations` (
	`id` char(36) NOT NULL,
	`producer_id` char(36) NOT NULL,
	`code` varchar(5) NOT NULL,
	`name` varchar(40) NOT NULL,
	`status` enum('active','inactive') NOT NULL DEFAULT 'active',
	`version` int NOT NULL DEFAULT 1,
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `stations_id` PRIMARY KEY(`id`),
	CONSTRAINT `stations_producer_code_unique` UNIQUE(`producer_id`,`code`)
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` char(36) NOT NULL,
	`name` varchar(80) NOT NULL,
	`username` varchar(32) NOT NULL,
	`email` varchar(254),
	`role` enum('superadmin','admin','staff') NOT NULL,
	`producer_id` char(36),
	`status` enum('active','invited','inactive') NOT NULL DEFAULT 'active',
	`default_station_id` char(36),
	`password_hash` varchar(255) NOT NULL,
	`must_change_password` boolean NOT NULL DEFAULT true,
	`password_changed_at` datetime(3) NOT NULL,
	`version` int NOT NULL DEFAULT 1,
	`created_at` datetime(3) NOT NULL,
	`created_by` char(36),
	`updated_at` datetime(3) NOT NULL,
	`updated_by` char(36),
	CONSTRAINT `users_id` PRIMARY KEY(`id`),
	CONSTRAINT `users_username_unique` UNIQUE(`username`),
	CONSTRAINT `users_email_unique` UNIQUE(`email`)
);
--> statement-breakpoint
ALTER TABLE `sessions` ADD CONSTRAINT `sessions_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `sessions` ADD CONSTRAINT `sessions_station_id_stations_id_fk` FOREIGN KEY (`station_id`) REFERENCES `stations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `stations` ADD CONSTRAINT `stations_producer_id_producers_id_fk` FOREIGN KEY (`producer_id`) REFERENCES `producers`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `users` ADD CONSTRAINT `users_producer_id_producers_id_fk` FOREIGN KEY (`producer_id`) REFERENCES `producers`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `users` ADD CONSTRAINT `users_default_station_id_stations_id_fk` FOREIGN KEY (`default_station_id`) REFERENCES `stations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `audit_occurred_idx` ON `audit_events` (`occurred_at`);--> statement-breakpoint
CREATE INDEX `audit_actor_idx` ON `audit_events` (`actor_user_id`,`occurred_at`);--> statement-breakpoint
CREATE INDEX `audit_target_idx` ON `audit_events` (`target_type`,`target_id`,`occurred_at`);--> statement-breakpoint
CREATE INDEX `audit_action_idx` ON `audit_events` (`action`,`occurred_at`);--> statement-breakpoint
CREATE INDEX `sessions_user_idx` ON `sessions` (`user_id`);--> statement-breakpoint
CREATE INDEX `users_role_status_idx` ON `users` (`role`,`status`);--> statement-breakpoint
CREATE INDEX `users_producer_role_idx` ON `users` (`producer_id`,`role`,`status`);