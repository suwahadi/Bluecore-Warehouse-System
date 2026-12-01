CREATE TABLE `carton_lacks` (
	`id` char(36) NOT NULL,
	`carton_id` char(36) NOT NULL,
	`qty` int NOT NULL,
	`scanned` int NOT NULL,
	`by` char(36) NOT NULL,
	`at` datetime(3) NOT NULL,
	CONSTRAINT `carton_lacks_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `packing_holds` (
	`id` char(36) NOT NULL,
	`job_id` char(36) NOT NULL,
	`bn` varchar(40) NOT NULL,
	`qty` int NOT NULL,
	`reason` varchar(200) NOT NULL,
	`by` char(36) NOT NULL,
	`at` datetime(3) NOT NULL,
	CONSTRAINT `packing_holds_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `packing_qa` (
	`id` char(36) NOT NULL,
	`job_id` char(36) NOT NULL,
	`bn` varchar(40) NOT NULL,
	`failed` json NOT NULL,
	`hold` int NOT NULL,
	`by` char(36) NOT NULL,
	`at` datetime(3) NOT NULL,
	CONSTRAINT `packing_qa_id` PRIMARY KEY(`id`),
	CONSTRAINT `packing_qa_job_bn_unique` UNIQUE(`job_id`,`bn`)
);
--> statement-breakpoint
ALTER TABLE `cartons` ADD `packing_by` char(36);--> statement-breakpoint
ALTER TABLE `cartons` ADD `packing_station` varchar(20);--> statement-breakpoint
ALTER TABLE `cartons` ADD `packing_open_id` char(36);--> statement-breakpoint
ALTER TABLE `cartons` ADD `packing_opened_at` datetime(3);--> statement-breakpoint
ALTER TABLE `cartons` ADD `packing_seen_at` datetime(3);--> statement-breakpoint
ALTER TABLE `cartons` ADD `closed_by` char(36);--> statement-breakpoint
ALTER TABLE `cartons` ADD `closed_station` varchar(20);--> statement-breakpoint
ALTER TABLE `cartons` ADD `closed_at` datetime(3);--> statement-breakpoint
ALTER TABLE `cartons` ADD `weight_grams` int;--> statement-breakpoint
ALTER TABLE `cartons` ADD `scanned` int;--> statement-breakpoint
ALTER TABLE `cartons` ADD `recording` json;--> statement-breakpoint
ALTER TABLE `carton_lacks` ADD CONSTRAINT `carton_lacks_carton_id_cartons_id_fk` FOREIGN KEY (`carton_id`) REFERENCES `cartons`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `carton_lacks` ADD CONSTRAINT `carton_lacks_by_users_id_fk` FOREIGN KEY (`by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `packing_holds` ADD CONSTRAINT `packing_holds_job_id_production_jobs_id_fk` FOREIGN KEY (`job_id`) REFERENCES `production_jobs`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `packing_holds` ADD CONSTRAINT `packing_holds_by_users_id_fk` FOREIGN KEY (`by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `packing_qa` ADD CONSTRAINT `packing_qa_job_id_production_jobs_id_fk` FOREIGN KEY (`job_id`) REFERENCES `production_jobs`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `packing_qa` ADD CONSTRAINT `packing_qa_by_users_id_fk` FOREIGN KEY (`by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `carton_lacks_carton_idx` ON `carton_lacks` (`carton_id`);--> statement-breakpoint
CREATE INDEX `packing_holds_job_idx` ON `packing_holds` (`job_id`);--> statement-breakpoint
ALTER TABLE `cartons` ADD CONSTRAINT `cartons_packing_by_users_id_fk` FOREIGN KEY (`packing_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `cartons` ADD CONSTRAINT `cartons_closed_by_users_id_fk` FOREIGN KEY (`closed_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;