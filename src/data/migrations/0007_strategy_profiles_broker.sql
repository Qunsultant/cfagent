ALTER TABLE `mas_strategy_profiles` ADD COLUMN `broker` TEXT NOT NULL DEFAULT 'etrade';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `mas_strategy_profile_cutover` (
  `user_login` TEXT PRIMARY KEY,
  `broker` TEXT NOT NULL,
  `copied_count` INTEGER NOT NULL DEFAULT 0,
  `skipped_count` INTEGER NOT NULL DEFAULT 0,
  `completed_at` TEXT NOT NULL
);
--> statement-breakpoint
