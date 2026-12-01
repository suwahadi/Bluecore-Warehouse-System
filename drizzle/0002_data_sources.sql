CREATE TABLE `carton_standards` (
	`position` int NOT NULL,
	`package` varchar(200) NOT NULL,
	`size` varchar(100) NOT NULL,
	`per_box` int NOT NULL,
	`box` enum('Kardus L','Kardus XL') NOT NULL,
	`status` varchar(100) NOT NULL,
	`users` json NOT NULL,
	`codes` json NOT NULL,
	`layout` varchar(255) NOT NULL,
	`layer` varchar(255) NOT NULL,
	`partition_note` varchar(255) NOT NULL,
	CONSTRAINT `carton_standards_position` PRIMARY KEY(`position`)
);
--> statement-breakpoint
CREATE TABLE `data_imports` (
	`id` char(36) NOT NULL,
	`source` enum('ean','karton','kode','po') NOT NULL,
	`label` varchar(160) NOT NULL,
	`sha256` char(64) NOT NULL,
	`content` json NOT NULL,
	`review` json NOT NULL,
	`base_version_id` char(36),
	`created_by` char(36) NOT NULL,
	`expires_at` datetime(3) NOT NULL,
	CONSTRAINT `data_imports_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `data_source_active` (
	`source` enum('ean','karton','kode','po') NOT NULL,
	`version_id` char(36),
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `data_source_active_source` PRIMARY KEY(`source`)
);
--> statement-breakpoint
CREATE TABLE `data_source_versions` (
	`id` char(36) NOT NULL,
	`source` enum('ean','karton','kode','po') NOT NULL,
	`n` int NOT NULL,
	`origin` enum('impor','aplikasi','pulihkan') NOT NULL,
	`label` varchar(160) NOT NULL,
	`note` varchar(200),
	`summary` varchar(200) NOT NULL,
	`sha256` char(64) NOT NULL,
	`content` json NOT NULL,
	`created_by` char(36) NOT NULL,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `data_source_versions_id` PRIMARY KEY(`id`),
	CONSTRAINT `data_source_versions_source_n_unique` UNIQUE(`source`,`n`)
);
--> statement-breakpoint
CREATE TABLE `manufacturers` (
	`m` int NOT NULL,
	`name` varchar(200) NOT NULL,
	CONSTRAINT `manufacturers_m` PRIMARY KEY(`m`)
);
--> statement-breakpoint
CREATE TABLE `product_codes` (
	`code` varchar(6) NOT NULL,
	`name` varchar(200) NOT NULL,
	CONSTRAINT `product_codes_code` PRIMARY KEY(`code`)
);
--> statement-breakpoint
CREATE TABLE `products` (
	`ean13` char(13) NOT NULL,
	`code` varchar(6),
	`name` varchar(200) NOT NULL,
	`size` varchar(100) NOT NULL,
	`producer_name` varchar(100) NOT NULL,
	`carton_package` varchar(200),
	`per_box` int,
	`box` enum('Kardus L','Kardus XL'),
	CONSTRAINT `products_ean13` PRIMARY KEY(`ean13`)
);
--> statement-breakpoint
CREATE TABLE `purchase_orders` (
	`id` char(36) NOT NULL,
	`producer_id` char(36) NOT NULL,
	`number` varchar(100) NOT NULL,
	`no` int NOT NULL,
	`planned` varchar(10) NOT NULL,
	`issued` varchar(10) NOT NULL,
	`deadline` varchar(10) NOT NULL,
	`product` varchar(200) NOT NULL,
	`variant` varchar(100) NOT NULL,
	`sku` varchar(100) NOT NULL,
	`qty` int NOT NULL,
	`origin` enum('file','aplikasi') NOT NULL,
	`file_per_box` int,
	`file_box` varchar(100) NOT NULL,
	`ean13` char(13),
	`product_code` varchar(6),
	`per_box` int,
	`box` enum('Kardus L','Kardus XL'),
	`issues` json NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `purchase_orders_id` PRIMARY KEY(`id`),
	CONSTRAINT `purchase_orders_producer_number_unique` UNIQUE(`producer_id`,`number`)
);
--> statement-breakpoint
ALTER TABLE `producers` ADD `manufacturer_no` int;--> statement-breakpoint
ALTER TABLE `producers` ADD `label_name` varchar(60);--> statement-breakpoint
ALTER TABLE `producers` ADD `barcode_block` int;--> statement-breakpoint
ALTER TABLE `producers` ADD CONSTRAINT `producers_barcode_block_unique` UNIQUE(`barcode_block`);--> statement-breakpoint
ALTER TABLE `data_imports` ADD CONSTRAINT `data_imports_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `data_source_active` ADD CONSTRAINT `data_source_active_version_id_data_source_versions_id_fk` FOREIGN KEY (`version_id`) REFERENCES `data_source_versions`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `data_source_versions` ADD CONSTRAINT `data_source_versions_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `purchase_orders` ADD CONSTRAINT `purchase_orders_producer_id_producers_id_fk` FOREIGN KEY (`producer_id`) REFERENCES `producers`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `data_imports_expires_idx` ON `data_imports` (`expires_at`);--> statement-breakpoint
CREATE INDEX `purchase_orders_ean_idx` ON `purchase_orders` (`ean13`);