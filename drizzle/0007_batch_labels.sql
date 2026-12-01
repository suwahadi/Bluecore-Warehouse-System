CREATE TABLE `batch_label_prints` (
	`id` char(36) NOT NULL,
	`job_id` char(36) NOT NULL,
	`size` enum('kecil','besar') NOT NULL,
	`printed_at` datetime(3) NOT NULL,
	`printed_by` char(36) NOT NULL,
	`reprint_request_id` char(36),
	CONSTRAINT `batch_label_prints_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `batch_label_prints` ADD CONSTRAINT `batch_label_prints_job_id_production_jobs_id_fk` FOREIGN KEY (`job_id`) REFERENCES `production_jobs`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `batch_label_prints` ADD CONSTRAINT `batch_label_prints_printed_by_users_id_fk` FOREIGN KEY (`printed_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `batch_label_prints_job_idx` ON `batch_label_prints` (`job_id`);