CREATE TABLE `invites` (
	`id` text PRIMARY KEY,
	`token_hash` text NOT NULL UNIQUE,
	`member_id` text,
	`name` text,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL,
	`expires_at` text NOT NULL,
	`used_at` text,
	`passkey_id` text,
	`canceled_at` text,
	CONSTRAINT `fk_invites_member_id_members_id_fk` FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_invites_created_by_members_id_fk` FOREIGN KEY (`created_by`) REFERENCES `members`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE `auth_challenges` ADD `invite_id` text;