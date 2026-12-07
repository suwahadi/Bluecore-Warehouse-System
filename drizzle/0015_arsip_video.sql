CREATE TABLE `recordings` (
	`id` char(36) NOT NULL,
	`producer_id` char(36) NOT NULL,
	`job_id` char(36) NOT NULL,
	`carton_id` char(36) NOT NULL,
	`packed_by` char(36),
	`station` varchar(20),
	`started_at` datetime(3) NOT NULL,
	`ended_at` datetime(3) NOT NULL,
	`duration_ms` int NOT NULL,
	`bytes` bigint unsigned NOT NULL,
	`sha256` char(64) NOT NULL,
	`audio` boolean NOT NULL,
	`device_name` varchar(60) NOT NULL,
	`typed_inputs` int,
	`wrong_scans` int,
	`scanned` int,
	`weight_grams` int,
	`weight_check` enum('sesuai','menyimpang','manual'),
	`markers` json NOT NULL,
	`storage_key` varchar(200),
	`uploaded_at` datetime(3),
	`uploaded_by` char(36),
	`held_at` datetime(3),
	`held_by` char(36),
	`held_role` enum('superadmin','admin'),
	`purged_at` datetime(3),
	`cancellation_id` char(36),
	CONSTRAINT `recordings_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `recordings` ADD CONSTRAINT `recordings_producer_id_producers_id_fk` FOREIGN KEY (`producer_id`) REFERENCES `producers`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `recordings` ADD CONSTRAINT `recordings_job_id_production_jobs_id_fk` FOREIGN KEY (`job_id`) REFERENCES `production_jobs`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `recordings` ADD CONSTRAINT `recordings_carton_id_cartons_id_fk` FOREIGN KEY (`carton_id`) REFERENCES `cartons`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `recordings` ADD CONSTRAINT `recordings_packed_by_users_id_fk` FOREIGN KEY (`packed_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `recordings` ADD CONSTRAINT `recordings_uploaded_by_users_id_fk` FOREIGN KEY (`uploaded_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `recordings` ADD CONSTRAINT `recordings_held_by_users_id_fk` FOREIGN KEY (`held_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `recordings` ADD CONSTRAINT `recordings_cancellation_id_packing_cancellations_id_fk` FOREIGN KEY (`cancellation_id`) REFERENCES `packing_cancellations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `recordings_producer_started_idx` ON `recordings` (`producer_id`,`started_at`);--> statement-breakpoint
CREATE INDEX `recordings_station_idx` ON `recordings` (`producer_id`,`station`);--> statement-breakpoint
CREATE INDEX `recordings_packer_idx` ON `recordings` (`packed_by`);--> statement-breakpoint
CREATE INDEX `recordings_carton_idx` ON `recordings` (`carton_id`);--> statement-breakpoint
CREATE INDEX `recordings_pending_idx` ON `recordings` (`producer_id`,`storage_key`,`started_at`);