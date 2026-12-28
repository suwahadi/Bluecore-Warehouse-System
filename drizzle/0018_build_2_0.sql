CREATE TABLE `po_closures` (
	`id` char(36) NOT NULL,
	`producer_id` char(36) NOT NULL,
	`number` varchar(100) NOT NULL,
	`number_key` varchar(120) NOT NULL,
	`issue` int NOT NULL,
	`kind` enum('reject','hapus') NOT NULL,
	`order` json NOT NULL,
	`product_code` varchar(6),
	`per_box` int,
	`box` enum('Kardus L','Kardus XL'),
	`total` int NOT NULL,
	`job_id` char(36),
	`reason` varchar(300),
	`closed_by` char(36) NOT NULL,
	`closed_at` datetime(3) NOT NULL,
	`restored_at` datetime(3),
	CONSTRAINT `po_closures_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `cartons` MODIFY COLUMN `status` enum('siap','packing','selesai','terkirim','ditarik') NOT NULL DEFAULT 'siap';--> statement-breakpoint
ALTER TABLE `reprint_requests` MODIFY COLUMN `status` enum('menunggu','disetujui','ditolak','sebagian','dipakai','batal') NOT NULL DEFAULT 'menunggu';--> statement-breakpoint
ALTER TABLE `cartons` ADD `barcode` char(14);--> statement-breakpoint
ALTER TABLE `production_jobs` ADD `issue` int DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `production_jobs` ADD `active` boolean DEFAULT true;--> statement-breakpoint
ALTER TABLE `production_jobs` ADD `label_year` int;--> statement-breakpoint
ALTER TABLE `production_jobs` ADD `label_batch` int;--> statement-breakpoint
ALTER TABLE `production_jobs` ADD `label_suffix` int;--> statement-breakpoint
ALTER TABLE `purchase_orders` ADD `issue` int DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE `reprint_requests` ADD `carton_indexes` json;--> statement-breakpoint
ALTER TABLE `reprint_requests` ADD `used_indexes` json;--> statement-breakpoint
ALTER TABLE `reprint_requests` ADD `pending_indexes` json;--> statement-breakpoint
ALTER TABLE `cartons` ADD CONSTRAINT `cartons_barcode_unique` UNIQUE(`barcode`);--> statement-breakpoint
ALTER TABLE `production_jobs` ADD CONSTRAINT `production_jobs_producer_number_active_unique` UNIQUE(`producer_id`,`number`,`active`);--> statement-breakpoint
ALTER TABLE `production_jobs` DROP INDEX `production_jobs_producer_number_unique`;--> statement-breakpoint
ALTER TABLE `po_closures` ADD CONSTRAINT `po_closures_producer_id_producers_id_fk` FOREIGN KEY (`producer_id`) REFERENCES `producers`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `po_closures` ADD CONSTRAINT `po_closures_job_id_production_jobs_id_fk` FOREIGN KEY (`job_id`) REFERENCES `production_jobs`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `po_closures` ADD CONSTRAINT `po_closures_closed_by_users_id_fk` FOREIGN KEY (`closed_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `po_closures_number_idx` ON `po_closures` (`producer_id`,`number_key`);--> statement-breakpoint
CREATE INDEX `po_closures_job_idx` ON `po_closures` (`job_id`);