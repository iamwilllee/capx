CREATE TABLE `market_recipe` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`author` text DEFAULT '' NOT NULL,
	`version` text DEFAULT '' NOT NULL,
	`hosts` text NOT NULL,
	`body` text NOT NULL,
	`status` text DEFAULT 'published' NOT NULL,
	`installs` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `market_recipe_status_idx` ON `market_recipe` (`status`,`updated_at`);--> statement-breakpoint
CREATE TABLE `market_submission` (
	`id` text PRIMARY KEY NOT NULL,
	`recipe_id` text NOT NULL,
	`name` text NOT NULL,
	`body` text NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`risk` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`reject_reason` text,
	`created_at` integer NOT NULL,
	`reviewed_at` integer
);
--> statement-breakpoint
CREATE INDEX `market_submission_status_idx` ON `market_submission` (`status`,`created_at`);