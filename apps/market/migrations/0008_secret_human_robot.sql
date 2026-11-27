CREATE TABLE `billing_dodo_purchase` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text,
	`owner_ref` text NOT NULL,
	`product_id` text NOT NULL,
	`session_id` text,
	`payment_id` text,
	`checkout_url` text,
	`status` text NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `billing_dodo_purchase_session_id_unique` ON `billing_dodo_purchase` (`session_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `billing_dodo_purchase_payment_id_unique` ON `billing_dodo_purchase` (`payment_id`);--> statement-breakpoint
CREATE INDEX `billing_dodo_purchase_user_idx` ON `billing_dodo_purchase` (`user_id`);