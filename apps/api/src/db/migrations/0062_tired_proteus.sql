CREATE TABLE `item_watchers` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`project_id` text NOT NULL,
	`item_id` text NOT NULL,
	`user_id` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`tenant_id`,`user_id`) REFERENCES `users`(`tenant_id`,`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`tenant_id`,`project_id`) REFERENCES `projects`(`tenant_id`,`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`tenant_id`,`item_id`) REFERENCES `items`(`tenant_id`,`id`) ON UPDATE no action ON DELETE cascade
);--> statement-breakpoint
CREATE UNIQUE INDEX `item_watchers_tenant_item_user_unique` ON `item_watchers` (`tenant_id`,`item_id`,`user_id`);--> statement-breakpoint
CREATE INDEX `item_watchers_tenant_user_idx` ON `item_watchers` (`tenant_id`,`user_id`);--> statement-breakpoint
CREATE TABLE `notification_catalog_settings` (
	`tenant_id` text NOT NULL,
	`event_key` text NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	`mandatory` integer DEFAULT false NOT NULL,
	`default_enabled` integer DEFAULT true NOT NULL,
	`default_email_enabled` integer DEFAULT true NOT NULL,
	`default_email_timing` text DEFAULT 'IMMEDIATE' NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	PRIMARY KEY(`tenant_id`, `event_key`),
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "notification_catalog_settings_timing_check" CHECK("notification_catalog_settings"."default_email_timing" IN ('IMMEDIATE','DIGEST','BOTH'))
);--> statement-breakpoint
CREATE TABLE `notification_deliveries` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`notification_id` text NOT NULL,
	`user_id` text NOT NULL,
	`channel` text DEFAULT 'EMAIL' NOT NULL,
	`status` text DEFAULT 'PENDING' NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`next_attempt_at` text NOT NULL,
	`lease_owner` text,
	`lease_expires_at` text,
	`last_error_code` text,
	`last_error_at` text,
	`sent_at` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "notification_deliveries_attempts_check" CHECK("notification_deliveries"."attempts" >= 0)
);--> statement-breakpoint
CREATE UNIQUE INDEX `notification_deliveries_notification_channel_unique` ON `notification_deliveries` (`notification_id`,`channel`);--> statement-breakpoint
CREATE INDEX `notification_deliveries_queue_scan_idx` ON `notification_deliveries` (`status`,`next_attempt_at`);--> statement-breakpoint
CREATE INDEX `notification_deliveries_lease_idx` ON `notification_deliveries` (`status`,`lease_expires_at`);--> statement-breakpoint
CREATE INDEX `notification_deliveries_tenant_user_idx` ON `notification_deliveries` (`tenant_id`,`user_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `notification_digest_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`user_id` text NOT NULL,
	`local_date` text NOT NULL,
	`status` text DEFAULT 'PENDING' NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`item_count` integer DEFAULT 0 NOT NULL,
	`next_attempt_at` text NOT NULL,
	`lease_owner` text,
	`lease_expires_at` text,
	`last_error` text,
	`sent_at` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "notification_digest_runs_attempts_check" CHECK("notification_digest_runs"."attempts" >= 0)
);--> statement-breakpoint
CREATE UNIQUE INDEX `notification_digest_runs_tenant_user_date_unique` ON `notification_digest_runs` (`tenant_id`,`user_id`,`local_date`);--> statement-breakpoint
CREATE INDEX `notification_digest_runs_queue_scan_idx` ON `notification_digest_runs` (`status`,`next_attempt_at`);--> statement-breakpoint
CREATE TABLE `notification_events` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`project_id` text,
	`event_key` text NOT NULL,
	`actor_id` text,
	`actor_kind` text DEFAULT 'SYSTEM' NOT NULL,
	`item_id` text,
	`item_title_snapshot` text,
	`payload_json` text DEFAULT '{}' NOT NULL,
	`occurred_at` text NOT NULL,
	`idempotency_key` text NOT NULL,
	`status` text DEFAULT 'PENDING' NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`last_error` text,
	`expanded_at` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "notification_events_attempts_check" CHECK("notification_events"."attempts" >= 0)
);--> statement-breakpoint
CREATE UNIQUE INDEX `notification_events_tenant_idempotency_unique` ON `notification_events` (`tenant_id`,`idempotency_key`);--> statement-breakpoint
CREATE INDEX `notification_events_queue_scan_idx` ON `notification_events` (`status`,`occurred_at`);--> statement-breakpoint
CREATE INDEX `notification_events_tenant_project_date_idx` ON `notification_events` (`tenant_id`,`project_id`,`occurred_at`);--> statement-breakpoint
CREATE INDEX `notification_events_tenant_item_idx` ON `notification_events` (`tenant_id`,`item_id`);--> statement-breakpoint
CREATE TABLE `notification_incidents` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`kind` text NOT NULL,
	`status` text DEFAULT 'OPEN' NOT NULL,
	`consecutive_failures` integer DEFAULT 0 NOT NULL,
	`cause_code` text,
	`opened_at` text NOT NULL,
	`resolved_at` text,
	`last_alert_at` text,
	`alert_count` integer DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "notification_incidents_kind_check" CHECK("notification_incidents"."kind" IN ('DELIVERY_FAILURE','PROVIDER_PAUSED')),
	CONSTRAINT "notification_incidents_status_check" CHECK("notification_incidents"."status" IN ('OPEN','RESOLVED')),
	CONSTRAINT "notification_incidents_failures_check" CHECK("notification_incidents"."consecutive_failures" >= 0)
);--> statement-breakpoint
CREATE UNIQUE INDEX `notification_incidents_open_unique` ON `notification_incidents` (`tenant_id`,`kind`) WHERE "notification_incidents"."status" = 'OPEN';--> statement-breakpoint
CREATE INDEX `notification_incidents_tenant_status_idx` ON `notification_incidents` (`tenant_id`,`status`,`opened_at`);--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`user_id` text NOT NULL,
	`event_id` text NOT NULL,
	`event_key` text NOT NULL,
	`project_id` text,
	`item_id` text,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`payload_json` text DEFAULT '{}' NOT NULL,
	`reason_code` text,
	`link_url` text,
	`dedupe_key` text NOT NULL,
	`read_at` text,
	`expires_at` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`tenant_id`,`user_id`) REFERENCES `users`(`tenant_id`,`id`) ON UPDATE no action ON DELETE cascade
);--> statement-breakpoint
CREATE UNIQUE INDEX `notifications_tenant_user_dedupe_unique` ON `notifications` (`tenant_id`,`user_id`,`dedupe_key`);--> statement-breakpoint
CREATE INDEX `notifications_tenant_user_created_idx` ON `notifications` (`tenant_id`,`user_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `notifications_tenant_user_read_idx` ON `notifications` (`tenant_id`,`user_id`,`read_at`);--> statement-breakpoint
CREATE INDEX `notifications_tenant_project_created_idx` ON `notifications` (`tenant_id`,`project_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `tenant_email_settings` (
	`tenant_id` text PRIMARY KEY NOT NULL,
	`provider` text,
	`enabled` integer DEFAULT false NOT NULL,
	`from_address` text,
	`from_name` text,
	`reply_to` text,
	`smtp_host` text,
	`smtp_port` integer,
	`smtp_secure` integer DEFAULT true NOT NULL,
	`smtp_user` text,
	`graph_tenant_id` text,
	`graph_client_id` text,
	`graph_sender` text,
	`secret_ciphertext` text,
	`secret_version` integer,
	`validation_status` text DEFAULT 'UNVALIDATED' NOT NULL,
	`validated_at` text,
	`last_tested_at` text,
	`paused_at` text,
	`pause_reason` text,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "tenant_email_settings_provider_check" CHECK("tenant_email_settings"."provider" IS NULL OR "tenant_email_settings"."provider" IN ('SMTP','MICROSOFT_GRAPH')),
	CONSTRAINT "tenant_email_settings_status_check" CHECK("tenant_email_settings"."validation_status" IN ('UNVALIDATED','VALID','INVALID'))
);--> statement-breakpoint
CREATE TABLE `tenant_notification_settings` (
	`tenant_id` text PRIMARY KEY NOT NULL,
	`enabled` integer DEFAULT false NOT NULL,
	`queue_interval_minutes` integer DEFAULT 5 NOT NULL,
	`max_attempts` integer DEFAULT 5 NOT NULL,
	`batch_size` integer DEFAULT 50 NOT NULL,
	`business_days` text DEFAULT '1,2,3,4,5' NOT NULL,
	`business_start_minutes` integer DEFAULT 480 NOT NULL,
	`business_end_minutes` integer DEFAULT 1080 NOT NULL,
	`digest_time_minutes` integer DEFAULT 1080 NOT NULL,
	`retention_days` integer DEFAULT 90 NOT NULL,
	`purge_interval_hours` integer DEFAULT 24 NOT NULL,
	`timezone` text DEFAULT 'America/Sao_Paulo' NOT NULL,
	`digest_item_limit` integer DEFAULT 50 NOT NULL,
	`last_purge_at` text,
	`last_purge_removed` integer DEFAULT 0 NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "tenant_notification_settings_queue_interval_check" CHECK("tenant_notification_settings"."queue_interval_minutes" BETWEEN 1 AND 1440),
	CONSTRAINT "tenant_notification_settings_attempts_check" CHECK("tenant_notification_settings"."max_attempts" BETWEEN 1 AND 20),
	CONSTRAINT "tenant_notification_settings_batch_check" CHECK("tenant_notification_settings"."batch_size" BETWEEN 1 AND 500),
	CONSTRAINT "tenant_notification_settings_business_check" CHECK("tenant_notification_settings"."business_start_minutes" BETWEEN 0 AND 1439 AND "tenant_notification_settings"."business_end_minutes" BETWEEN 1 AND 1440),
	CONSTRAINT "tenant_notification_settings_digest_time_check" CHECK("tenant_notification_settings"."digest_time_minutes" BETWEEN 0 AND 1439),
	CONSTRAINT "tenant_notification_settings_retention_check" CHECK("tenant_notification_settings"."retention_days" BETWEEN 1 AND 3650),
	CONSTRAINT "tenant_notification_settings_purge_check" CHECK("tenant_notification_settings"."purge_interval_hours" BETWEEN 1 AND 168),
	CONSTRAINT "tenant_notification_settings_digest_limit_check" CHECK("tenant_notification_settings"."digest_item_limit" BETWEEN 10 AND 200)
);--> statement-breakpoint
CREATE TABLE `user_invitations` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`user_id` text NOT NULL,
	`email` text NOT NULL,
	`token_hash` text NOT NULL,
	`status` text DEFAULT 'PENDING' NOT NULL,
	`expires_at` text NOT NULL,
	`sent_at` text,
	`accepted_at` text,
	`revoked_at` text,
	`email_attempts` integer DEFAULT 0 NOT NULL,
	`email_next_attempt_at` text,
	`email_lease_owner` text,
	`email_lease_expires_at` text,
	`last_error` text,
	`created_by` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`tenant_id`,`user_id`) REFERENCES `users`(`tenant_id`,`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "user_invitations_status_check" CHECK("user_invitations"."status" IN ('PENDING','SENT','FAILED','ACCEPTED','EXPIRED','REVOKED')),
	CONSTRAINT "user_invitations_attempts_check" CHECK("user_invitations"."email_attempts" >= 0)
);--> statement-breakpoint
CREATE UNIQUE INDEX `user_invitations_token_hash_unique` ON `user_invitations` (`token_hash`);--> statement-breakpoint
CREATE UNIQUE INDEX `user_invitations_pending_user_unique` ON `user_invitations` (`tenant_id`,`user_id`) WHERE "user_invitations"."status" IN ('PENDING','SENT','FAILED');--> statement-breakpoint
CREATE INDEX `user_invitations_email_queue_idx` ON `user_invitations` (`status`,`email_next_attempt_at`);--> statement-breakpoint
CREATE INDEX `user_invitations_tenant_email_idx` ON `user_invitations` (`tenant_id`,`email`);--> statement-breakpoint
CREATE TABLE `user_notification_preferences` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`user_id` text NOT NULL,
	`event_key` text NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	`email_enabled` integer DEFAULT true NOT NULL,
	`email_timing` text DEFAULT 'IMMEDIATE' NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`tenant_id`,`user_id`) REFERENCES `users`(`tenant_id`,`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "user_notification_preferences_timing_check" CHECK("user_notification_preferences"."email_timing" IN ('IMMEDIATE','DIGEST','BOTH'))
);--> statement-breakpoint
CREATE UNIQUE INDEX `user_notification_preferences_tenant_user_event_unique` ON `user_notification_preferences` (`tenant_id`,`user_id`,`event_key`);--> statement-breakpoint
ALTER TABLE `users` ADD `timezone` text;
