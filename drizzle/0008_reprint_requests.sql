CREATE TABLE `reprint_requests` (
	`id` char(36) NOT NULL,
	`producer_id` char(36) NOT NULL,
	`job_id` char(36) NOT NULL,
	`kind` enum('label','batch') NOT NULL,
	`carton_index` int,
	`label` varchar(160) NOT NULL,
	`reason` varchar(200) NOT NULL,
	`requested_by` char(36) NOT NULL,
	`requested_at` datetime(3) NOT NULL,
	`status` enum('menunggu','disetujui','ditolak','dipakai') NOT NULL DEFAULT 'menunggu',
	`decided_by` char(36),
	`decided_at` datetime(3),
	`decision_note` varchar(200),
	`used_at` datetime(3),
	`version` int NOT NULL DEFAULT 1,
	CONSTRAINT `reprint_requests_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `reprint_requests` ADD CONSTRAINT `reprint_requests_producer_id_producers_id_fk` FOREIGN KEY (`producer_id`) REFERENCES `producers`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reprint_requests` ADD CONSTRAINT `reprint_requests_job_id_production_jobs_id_fk` FOREIGN KEY (`job_id`) REFERENCES `production_jobs`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reprint_requests` ADD CONSTRAINT `reprint_requests_requested_by_users_id_fk` FOREIGN KEY (`requested_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reprint_requests` ADD CONSTRAINT `reprint_requests_decided_by_users_id_fk` FOREIGN KEY (`decided_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `reprint_requests_job_idx` ON `reprint_requests` (`job_id`);--> statement-breakpoint
CREATE INDEX `reprint_requests_status_idx` ON `reprint_requests` (`status`);