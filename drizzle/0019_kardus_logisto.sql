ALTER TABLE `carton_standards` MODIFY COLUMN `box` enum('Kardus L','Kardus XL','Kardus Logisto') NOT NULL;--> statement-breakpoint
ALTER TABLE `po_closures` MODIFY COLUMN `box` enum('Kardus L','Kardus XL','Kardus Logisto');--> statement-breakpoint
ALTER TABLE `products` MODIFY COLUMN `box` enum('Kardus L','Kardus XL','Kardus Logisto');--> statement-breakpoint
ALTER TABLE `purchase_orders` MODIFY COLUMN `box` enum('Kardus L','Kardus XL','Kardus Logisto');