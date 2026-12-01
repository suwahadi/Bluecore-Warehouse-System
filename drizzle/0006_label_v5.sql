ALTER TABLE `producers` DROP INDEX `producers_barcode_block_unique`;--> statement-breakpoint
ALTER TABLE `carton_prints` MODIFY COLUMN `barcode` char(14);--> statement-breakpoint
ALTER TABLE `producers` ADD CONSTRAINT `producers_manufacturer_no_unique` UNIQUE(`manufacturer_no`);--> statement-breakpoint
ALTER TABLE `carton_prints` DROP COLUMN `barcode_id`;--> statement-breakpoint
ALTER TABLE `producers` DROP COLUMN `barcode_block`;