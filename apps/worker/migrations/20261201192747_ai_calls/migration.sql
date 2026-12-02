CREATE TABLE `ai_calls` (
	`id` text PRIMARY KEY,
	`at` text NOT NULL,
	`source` text NOT NULL,
	`task` text NOT NULL,
	`prompt` text,
	`profile` text NOT NULL,
	`model` text NOT NULL,
	`milliseconds` integer NOT NULL,
	`input_tokens` integer,
	`output_tokens` integer,
	`tries` integer NOT NULL,
	`outcome` text NOT NULL,
	`detail` text,
	`import_job_id` text
);
--> statement-breakpoint
CREATE INDEX `ai_calls_at_idx` ON `ai_calls` (`at`);