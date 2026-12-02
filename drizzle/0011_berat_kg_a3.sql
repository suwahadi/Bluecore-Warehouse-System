ALTER TABLE `batch_label_prints` ADD `sheet` enum('a3','tj') DEFAULT 'a3' NOT NULL;--> statement-breakpoint
ALTER TABLE `carton_prints` ADD `weight_grams` int;--> statement-breakpoint
ALTER TABLE `carton_standards` ADD `weight_grams` int;--> statement-breakpoint
ALTER TABLE `cartons` ADD `weight_label_grams` int;--> statement-breakpoint
ALTER TABLE `cartons` ADD `weight_check` enum('sesuai','menyimpang','manual');--> statement-breakpoint
ALTER TABLE `cartons` ADD `weight_confirmed_at` datetime(3);--> statement-breakpoint
ALTER TABLE `purchase_orders` ADD `carton_weight_grams` int;--> statement-breakpoint
UPDATE `batch_label_prints` SET `sheet` = 'tj';
