CREATE TABLE `app_settings` (
	`key` varchar(64) NOT NULL,
	`value` json NOT NULL,
	`version` int NOT NULL DEFAULT 1,
	`updated_at` datetime(3) NOT NULL,
	`updated_by` char(36) NOT NULL,
	CONSTRAINT `app_settings_key` PRIMARY KEY(`key`)
);
--> statement-breakpoint
CREATE TABLE `shipment_cartons` (
	`shipment_id` char(36) NOT NULL,
	`carton_id` char(36) NOT NULL,
	`job_id` char(36) NOT NULL,
	`carton_index` int NOT NULL,
	`state` enum('dicetak','diterima','tidak_ikut') NOT NULL DEFAULT 'dicetak',
	CONSTRAINT `shipment_cartons_shipment_id_carton_id_pk` PRIMARY KEY(`shipment_id`,`carton_id`)
);
--> statement-breakpoint
CREATE TABLE `shipment_files` (
	`id` char(36) NOT NULL,
	`shipment_id` char(36) NOT NULL,
	`validation_no` int NOT NULL,
	`stored_path` varchar(200) NOT NULL,
	`original_name` varchar(200) NOT NULL,
	`mime` varchar(40) NOT NULL,
	`size` int NOT NULL,
	`sha256` char(64) NOT NULL,
	`uploaded_by` char(36) NOT NULL,
	`uploaded_at` datetime(3) NOT NULL,
	CONSTRAINT `shipment_files_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `shipments` (
	`id` char(36) NOT NULL,
	`producer_id` char(36) NOT NULL,
	`number` varchar(40) NOT NULL,
	`period` char(7) NOT NULL,
	`seq` int NOT NULL,
	`batch` varchar(60),
	`status` enum('siap_jalan','terkirim','batal') NOT NULL DEFAULT 'siap_jalan',
	`sheet` json NOT NULL,
	`note` varchar(300),
	`printed_at` datetime(3) NOT NULL,
	`printed_by` char(36) NOT NULL,
	`delivered_at` datetime(3),
	`delivered_by` char(36),
	`delivered_note` varchar(300),
	`validation_no` int NOT NULL DEFAULT 0,
	`cancelled_at` datetime(3),
	`cancelled_by` char(36),
	`cancel_reason` varchar(300),
	`version` int NOT NULL DEFAULT 1,
	CONSTRAINT `shipments_id` PRIMARY KEY(`id`),
	CONSTRAINT `shipments_number_unique` UNIQUE(`number`),
	CONSTRAINT `shipments_producer_period_seq_unique` UNIQUE(`producer_id`,`period`,`seq`)
);
--> statement-breakpoint
ALTER TABLE `reprint_requests` MODIFY COLUMN `kind` enum('label','batch','sj') NOT NULL;--> statement-breakpoint
ALTER TABLE `reprint_requests` MODIFY COLUMN `status` enum('menunggu','disetujui','ditolak','dipakai','batal') NOT NULL DEFAULT 'menunggu';--> statement-breakpoint
ALTER TABLE `cartons` ADD `shipment_id` char(36);--> statement-breakpoint
ALTER TABLE `producers` ADD `sj_name` varchar(80);--> statement-breakpoint
ALTER TABLE `producers` ADD `sj_address` varchar(200);--> statement-breakpoint
ALTER TABLE `producers` ADD `sj_phone` varchar(40);--> statement-breakpoint
ALTER TABLE `reprint_requests` ADD `shipment_id` char(36);--> statement-breakpoint
ALTER TABLE `app_settings` ADD CONSTRAINT `app_settings_updated_by_users_id_fk` FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `shipment_cartons` ADD CONSTRAINT `shipment_cartons_shipment_id_shipments_id_fk` FOREIGN KEY (`shipment_id`) REFERENCES `shipments`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `shipment_cartons` ADD CONSTRAINT `shipment_cartons_carton_id_cartons_id_fk` FOREIGN KEY (`carton_id`) REFERENCES `cartons`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `shipment_cartons` ADD CONSTRAINT `shipment_cartons_job_id_production_jobs_id_fk` FOREIGN KEY (`job_id`) REFERENCES `production_jobs`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `shipment_files` ADD CONSTRAINT `shipment_files_shipment_id_shipments_id_fk` FOREIGN KEY (`shipment_id`) REFERENCES `shipments`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `shipment_files` ADD CONSTRAINT `shipment_files_uploaded_by_users_id_fk` FOREIGN KEY (`uploaded_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `shipments` ADD CONSTRAINT `shipments_producer_id_producers_id_fk` FOREIGN KEY (`producer_id`) REFERENCES `producers`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `shipments` ADD CONSTRAINT `shipments_printed_by_users_id_fk` FOREIGN KEY (`printed_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `shipments` ADD CONSTRAINT `shipments_delivered_by_users_id_fk` FOREIGN KEY (`delivered_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `shipments` ADD CONSTRAINT `shipments_cancelled_by_users_id_fk` FOREIGN KEY (`cancelled_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `shipment_cartons_carton_idx` ON `shipment_cartons` (`carton_id`);--> statement-breakpoint
CREATE INDEX `shipment_files_shipment_idx` ON `shipment_files` (`shipment_id`);--> statement-breakpoint
CREATE INDEX `shipments_producer_status_idx` ON `shipments` (`producer_id`,`status`);--> statement-breakpoint
ALTER TABLE `cartons` ADD CONSTRAINT `cartons_shipment_id_shipments_id_fk` FOREIGN KEY (`shipment_id`) REFERENCES `shipments`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reprint_requests` ADD CONSTRAINT `reprint_requests_shipment_id_shipments_id_fk` FOREIGN KEY (`shipment_id`) REFERENCES `shipments`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `cartons_shipment_idx` ON `cartons` (`shipment_id`);--> statement-breakpoint
CREATE INDEX `reprint_requests_shipment_idx` ON `reprint_requests` (`shipment_id`);