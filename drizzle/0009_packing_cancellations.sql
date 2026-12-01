CREATE TABLE `packing_cancellations` (
	`id` char(36) NOT NULL,
	`carton_id` char(36) NOT NULL,
	`cancelled_by` char(36) NOT NULL,
	`cancelled_at` datetime(3) NOT NULL,
	`reason` varchar(300) NOT NULL,
	`recording` json,
	CONSTRAINT `packing_cancellations_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `packing_cancellations` ADD CONSTRAINT `packing_cancellations_carton_id_cartons_id_fk` FOREIGN KEY (`carton_id`) REFERENCES `cartons`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `packing_cancellations` ADD CONSTRAINT `packing_cancellations_cancelled_by_users_id_fk` FOREIGN KEY (`cancelled_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `packing_cancellations_carton_idx` ON `packing_cancellations` (`carton_id`);