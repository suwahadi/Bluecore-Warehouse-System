CREATE TABLE `carton_prints` (
	`id` char(36) NOT NULL,
	`carton_id` char(36) NOT NULL,
	`run_id` char(36) NOT NULL,
	`printed_at` datetime(3) NOT NULL,
	`printed_by` char(36) NOT NULL,
	`reason` varchar(200),
	`barcode_id` int,
	`barcode` char(13),
	CONSTRAINT `carton_prints_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `cartons` (
	`id` char(36) NOT NULL,
	`job_id` char(36) NOT NULL,
	`carton_index` int NOT NULL,
	`code` varchar(20) NOT NULL,
	`status` enum('siap','packing','selesai','terkirim') NOT NULL DEFAULT 'siap',
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `cartons_id` PRIMARY KEY(`id`),
	CONSTRAINT `cartons_job_index_unique` UNIQUE(`job_id`,`carton_index`),
	CONSTRAINT `cartons_code_unique` UNIQUE(`code`)
);
--> statement-breakpoint
CREATE TABLE `production_jobs` (
	`id` char(36) NOT NULL,
	`producer_id` char(36) NOT NULL,
	`number` varchar(100) NOT NULL,
	`snapshot` json NOT NULL,
	`lots` json NOT NULL,
	`version` int NOT NULL DEFAULT 1,
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	`updated_by` char(36) NOT NULL,
	CONSTRAINT `production_jobs_id` PRIMARY KEY(`id`),
	CONSTRAINT `production_jobs_producer_number_unique` UNIQUE(`producer_id`,`number`)
);
--> statement-breakpoint
ALTER TABLE `purchase_orders` ADD `position` int NOT NULL;--> statement-breakpoint
ALTER TABLE `carton_prints` ADD CONSTRAINT `carton_prints_carton_id_cartons_id_fk` FOREIGN KEY (`carton_id`) REFERENCES `cartons`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `carton_prints` ADD CONSTRAINT `carton_prints_printed_by_users_id_fk` FOREIGN KEY (`printed_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `cartons` ADD CONSTRAINT `cartons_job_id_production_jobs_id_fk` FOREIGN KEY (`job_id`) REFERENCES `production_jobs`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `production_jobs` ADD CONSTRAINT `production_jobs_producer_id_producers_id_fk` FOREIGN KEY (`producer_id`) REFERENCES `producers`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `production_jobs` ADD CONSTRAINT `production_jobs_updated_by_users_id_fk` FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `carton_prints_run_idx` ON `carton_prints` (`run_id`);