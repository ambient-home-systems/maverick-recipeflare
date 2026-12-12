CREATE TABLE `cookbooks` (
	`id` text PRIMARY KEY,
	`name` text NOT NULL,
	`slug` text NOT NULL UNIQUE,
	`search` text NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `fk_cookbooks_created_by_members_id_fk` FOREIGN KEY (`created_by`) REFERENCES `members`(`id`) ON DELETE RESTRICT
);
--> statement-breakpoint
CREATE TABLE `made_it` (
	`id` text PRIMARY KEY,
	`recipe_id` text NOT NULL,
	`member_id` text NOT NULL,
	`made_on` text NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `fk_made_it_recipe_id_recipes_id_fk` FOREIGN KEY (`recipe_id`) REFERENCES `recipes`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_made_it_member_id_members_id_fk` FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON DELETE RESTRICT
);
--> statement-breakpoint
CREATE TABLE `member_recipes` (
	`member_id` text NOT NULL,
	`recipe_id` text NOT NULL,
	`favourite` integer DEFAULT false NOT NULL,
	`rating` integer,
	`updated_at` text NOT NULL,
	CONSTRAINT `member_recipes_pk` PRIMARY KEY(`member_id`, `recipe_id`),
	CONSTRAINT `fk_member_recipes_member_id_members_id_fk` FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_member_recipes_recipe_id_recipes_id_fk` FOREIGN KEY (`recipe_id`) REFERENCES `recipes`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `recipe_comments` (
	`id` text PRIMARY KEY,
	`recipe_id` text NOT NULL,
	`member_id` text NOT NULL,
	`text` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT `fk_recipe_comments_recipe_id_recipes_id_fk` FOREIGN KEY (`recipe_id`) REFERENCES `recipes`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_recipe_comments_member_id_members_id_fk` FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON DELETE RESTRICT
);
--> statement-breakpoint
ALTER TABLE `assets` ADD `made_it_id` text REFERENCES made_it(id) ON DELETE CASCADE;--> statement-breakpoint
CREATE UNIQUE INDEX `assets_one_made_photo_idx` ON `assets` (`made_it_id`);--> statement-breakpoint
CREATE INDEX `made_it_recipe_idx` ON `made_it` (`recipe_id`,`made_on`);--> statement-breakpoint
CREATE INDEX `member_recipes_recipe_idx` ON `member_recipes` (`recipe_id`);--> statement-breakpoint
CREATE INDEX `recipe_comments_recipe_idx` ON `recipe_comments` (`recipe_id`,`created_at`);