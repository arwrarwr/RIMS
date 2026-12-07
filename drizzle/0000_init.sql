CREATE TABLE `audit_log` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`action` text NOT NULL,
	`entity_id` text NOT NULL,
	`summary` text NOT NULL,
	`reason` text DEFAULT '' NOT NULL,
	`user_id` text NOT NULL,
	`approved_by` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`approved_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `audit_log_created_idx` ON `audit_log` (`created_at`);--> statement-breakpoint
CREATE TABLE `batch` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`product_id` integer NOT NULL,
	`batch_number` text DEFAULT '' NOT NULL,
	`expiry_date` text,
	`cost` integer NOT NULL,
	`remaining_quantity` integer NOT NULL,
	`received_at` integer NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `product`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "batch_not_negative" CHECK("batch"."remaining_quantity" >= 0)
);
--> statement-breakpoint
CREATE INDEX `batch_product_idx` ON `batch` (`product_id`);--> statement-breakpoint
CREATE TABLE `brand` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `brand_name_unique` ON `brand` (`name`);--> statement-breakpoint
CREATE TABLE `category` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `category_name_unique` ON `category` (`name`);--> statement-breakpoint
CREATE TABLE `corrective_action` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title` text NOT NULL,
	`reason` text NOT NULL,
	`category` text,
	`fishbone_id` integer,
	`responsible` text NOT NULL,
	`due_date` text NOT NULL,
	`stage` text NOT NULL,
	`plan_notes` text DEFAULT '' NOT NULL,
	`do_notes` text DEFAULT '' NOT NULL,
	`check_notes` text DEFAULT '' NOT NULL,
	`act_notes` text DEFAULT '' NOT NULL,
	`verification` text DEFAULT '' NOT NULL,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`closed_at` integer,
	FOREIGN KEY (`fishbone_id`) REFERENCES `fishbone`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `counter` (
	`name` text PRIMARY KEY NOT NULL,
	`value` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `day_closing` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`business_date` text NOT NULL,
	`opening_cash` integer NOT NULL,
	`cash_in` integer NOT NULL,
	`cash_out` integer NOT NULL,
	`expected_cash` integer NOT NULL,
	`counted_cash` integer NOT NULL,
	`variance` integer NOT NULL,
	`upi_total` integer NOT NULL,
	`card_total` integer NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`closed_by` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`closed_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `day_closing_business_date_unique` ON `day_closing` (`business_date`);--> statement-breakpoint
CREATE TABLE `fishbone` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`problem` text NOT NULL,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `fishbone_cause` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`fishbone_id` integer NOT NULL,
	`heading` text NOT NULL,
	`cause` text NOT NULL,
	FOREIGN KEY (`fishbone_id`) REFERENCES `fishbone`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `goods_receipt` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`grn_number` text NOT NULL,
	`request_key` text NOT NULL,
	`purchase_order_id` integer NOT NULL,
	`received_date` text NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`received_by` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`purchase_order_id`) REFERENCES `purchase_order`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`received_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `goods_receipt_grn_number_unique` ON `goods_receipt` (`grn_number`);--> statement-breakpoint
CREATE UNIQUE INDEX `goods_receipt_request_key_unique` ON `goods_receipt` (`request_key`);--> statement-breakpoint
CREATE TABLE `goods_receipt_line` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`goods_receipt_id` integer NOT NULL,
	`purchase_order_line_id` integer NOT NULL,
	`accepted_quantity` integer NOT NULL,
	`rejected_quantity` integer NOT NULL,
	`reject_reason` text DEFAULT '' NOT NULL,
	`batch_id` integer,
	FOREIGN KEY (`goods_receipt_id`) REFERENCES `goods_receipt`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`purchase_order_line_id`) REFERENCES `purchase_order_line`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`batch_id`) REFERENCES `batch`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `kpi_target` (
	`key` text PRIMARY KEY NOT NULL,
	`target` real NOT NULL
);
--> statement-breakpoint
CREATE TABLE `owner_pin` (
	`user_id` text PRIMARY KEY NOT NULL,
	`pin_hash` text NOT NULL,
	`failed_attempts` integer DEFAULT 0 NOT NULL,
	`locked_until` integer,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `payment` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`sale_id` integer,
	`sale_return_id` integer,
	`checkout_key` text,
	`kind` text NOT NULL,
	`method` text NOT NULL,
	`status` text NOT NULL,
	`amount` integer NOT NULL,
	`tendered` integer,
	`gateway_reference` text,
	`business_date` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`sale_id`) REFERENCES `sale`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`sale_return_id`) REFERENCES `sale_return`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `payment_gateway_reference_unique` ON `payment` (`gateway_reference`);--> statement-breakpoint
CREATE INDEX `payment_business_date_idx` ON `payment` (`business_date`);--> statement-breakpoint
CREATE INDEX `payment_sale_idx` ON `payment` (`sale_id`);--> statement-breakpoint
CREATE TABLE `product` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`category_id` integer NOT NULL,
	`brand_id` integer,
	`sku` text NOT NULL,
	`barcode` text,
	`hsn` text NOT NULL,
	`gst_rate` integer NOT NULL,
	`unit` text NOT NULL,
	`price` integer NOT NULL,
	`reorder_level` integer DEFAULT 0 NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`category_id`) REFERENCES `category`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`brand_id`) REFERENCES `brand`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `product_sku_unique` ON `product` (`sku`);--> statement-breakpoint
CREATE UNIQUE INDEX `product_barcode_unique` ON `product` (`barcode`);--> statement-breakpoint
CREATE TABLE `purchase_order` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`po_number` text NOT NULL,
	`supplier_id` integer NOT NULL,
	`status` text NOT NULL,
	`order_date` text NOT NULL,
	`expected_date` text NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`sent_at` integer,
	`cancelled_at` integer,
	FOREIGN KEY (`supplier_id`) REFERENCES `supplier`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `purchase_order_po_number_unique` ON `purchase_order` (`po_number`);--> statement-breakpoint
CREATE TABLE `purchase_order_line` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`purchase_order_id` integer NOT NULL,
	`product_id` integer NOT NULL,
	`quantity` integer NOT NULL,
	`cost` integer NOT NULL,
	FOREIGN KEY (`purchase_order_id`) REFERENCES `purchase_order`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`product_id`) REFERENCES `product`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `purchase_order_line_purchase_order_id_product_id_unique` ON `purchase_order_line` (`purchase_order_id`,`product_id`);--> statement-breakpoint
CREATE TABLE `quality_issue` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`category` text NOT NULL,
	`source_id` integer,
	`description` text NOT NULL,
	`occurred_on` text NOT NULL,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `quality_issue_date_idx` ON `quality_issue` (`occurred_on`,`category`);--> statement-breakpoint
CREATE TABLE `sale` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`invoice_number` text NOT NULL,
	`checkout_key` text NOT NULL,
	`status` text NOT NULL,
	`business_date` text NOT NULL,
	`customer_phone` text DEFAULT '' NOT NULL,
	`discount` integer NOT NULL,
	`taxable` integer NOT NULL,
	`cgst` integer NOT NULL,
	`sgst` integer NOT NULL,
	`total` integer NOT NULL,
	`cashier_id` text NOT NULL,
	`created_at` integer NOT NULL,
	`voided_at` integer,
	`void_reason` text,
	FOREIGN KEY (`cashier_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sale_invoice_number_unique` ON `sale` (`invoice_number`);--> statement-breakpoint
CREATE UNIQUE INDEX `sale_checkout_key_unique` ON `sale` (`checkout_key`);--> statement-breakpoint
CREATE INDEX `sale_business_date_idx` ON `sale` (`business_date`);--> statement-breakpoint
CREATE TABLE `sale_line` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`sale_id` integer NOT NULL,
	`product_id` integer NOT NULL,
	`product_name` text NOT NULL,
	`hsn` text NOT NULL,
	`unit` text NOT NULL,
	`quantity` integer NOT NULL,
	`price` integer NOT NULL,
	`gst_rate` integer NOT NULL,
	`discount` integer DEFAULT 0 NOT NULL,
	`discount_reason` text DEFAULT '' NOT NULL,
	`taxable` integer NOT NULL,
	`cgst` integer NOT NULL,
	`sgst` integer NOT NULL,
	`total` integer NOT NULL,
	FOREIGN KEY (`sale_id`) REFERENCES `sale`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`product_id`) REFERENCES `product`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `sale_line_sale_idx` ON `sale_line` (`sale_id`);--> statement-breakpoint
CREATE INDEX `sale_line_product_idx` ON `sale_line` (`product_id`);--> statement-breakpoint
CREATE TABLE `sale_line_batch` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`sale_line_id` integer NOT NULL,
	`batch_id` integer NOT NULL,
	`quantity` integer NOT NULL,
	`cost` integer NOT NULL,
	`returned_quantity` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`sale_line_id`) REFERENCES `sale_line`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`batch_id`) REFERENCES `batch`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `sale_line_batch_line_idx` ON `sale_line_batch` (`sale_line_id`);--> statement-breakpoint
CREATE TABLE `sale_return` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`return_number` text NOT NULL,
	`request_key` text NOT NULL,
	`sale_id` integer NOT NULL,
	`business_date` text NOT NULL,
	`refund_method` text NOT NULL,
	`refund` integer NOT NULL,
	`processed_by` text NOT NULL,
	`approved_by` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`sale_id`) REFERENCES `sale`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`processed_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`approved_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sale_return_return_number_unique` ON `sale_return` (`return_number`);--> statement-breakpoint
CREATE UNIQUE INDEX `sale_return_request_key_unique` ON `sale_return` (`request_key`);--> statement-breakpoint
CREATE INDEX `sale_return_sale_idx` ON `sale_return` (`sale_id`);--> statement-breakpoint
CREATE TABLE `sale_return_line` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`sale_return_id` integer NOT NULL,
	`sale_line_id` integer NOT NULL,
	`quantity` integer NOT NULL,
	`condition` text NOT NULL,
	`reason` text NOT NULL,
	`refund` integer NOT NULL,
	FOREIGN KEY (`sale_return_id`) REFERENCES `sale_return`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`sale_line_id`) REFERENCES `sale_line`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `stock_count` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`status` text NOT NULL,
	`count_date` text NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`posted_at` integer,
	FOREIGN KEY (`created_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `stock_count_line` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`stock_count_id` integer NOT NULL,
	`batch_id` integer NOT NULL,
	`system_quantity` integer NOT NULL,
	`counted_quantity` integer NOT NULL,
	`reason` text DEFAULT '' NOT NULL,
	FOREIGN KEY (`stock_count_id`) REFERENCES `stock_count`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`batch_id`) REFERENCES `batch`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `stock_count_line_stock_count_id_batch_id_unique` ON `stock_count_line` (`stock_count_id`,`batch_id`);--> statement-breakpoint
CREATE TABLE `stock_movement` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`batch_id` integer NOT NULL,
	`product_id` integer NOT NULL,
	`quantity` integer NOT NULL,
	`type` text NOT NULL,
	`source_id` integer,
	`reason` text DEFAULT '' NOT NULL,
	`user_id` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`batch_id`) REFERENCES `batch`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`product_id`) REFERENCES `product`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `stock_movement_product_idx` ON `stock_movement` (`product_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `stock_movement_batch_idx` ON `stock_movement` (`batch_id`);--> statement-breakpoint
CREATE TABLE `store_settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`address` text NOT NULL,
	`phone` text DEFAULT '' NOT NULL,
	`gstin` text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE `supplier` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`contact_name` text DEFAULT '' NOT NULL,
	`phone` text DEFAULT '' NOT NULL,
	`email` text DEFAULT '' NOT NULL,
	`address` text DEFAULT '' NOT NULL,
	`gstin` text DEFAULT '' NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `supplier_name_unique` ON `supplier` (`name`);--> statement-breakpoint
CREATE TABLE `account` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`provider_id` text NOT NULL,
	`user_id` text NOT NULL,
	`access_token` text,
	`refresh_token` text,
	`id_token` text,
	`access_token_expires_at` integer,
	`refresh_token_expires_at` integer,
	`scope` text,
	`password` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `account_userId_idx` ON `account` (`user_id`);--> statement-breakpoint
CREATE TABLE `session` (
	`id` text PRIMARY KEY NOT NULL,
	`expires_at` integer NOT NULL,
	`token` text NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer NOT NULL,
	`ip_address` text,
	`user_agent` text,
	`user_id` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `session_token_unique` ON `session` (`token`);--> statement-breakpoint
CREATE INDEX `session_userId_idx` ON `session` (`user_id`);--> statement-breakpoint
CREATE TABLE `user` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`email_verified` integer DEFAULT false NOT NULL,
	`image` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`role` text DEFAULT 'cashier' NOT NULL,
	`active` integer DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_email_unique` ON `user` (`email`);--> statement-breakpoint
CREATE TABLE `verification` (
	`id` text PRIMARY KEY NOT NULL,
	`identifier` text NOT NULL,
	`value` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `verification_identifier_idx` ON `verification` (`identifier`);