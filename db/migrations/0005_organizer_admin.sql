CREATE TABLE "system_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "system_settings_key_len" CHECK (char_length("system_settings"."key") between 1 and 80)
);
--> statement-breakpoint
ALTER TABLE "organizer_profiles" ADD COLUMN "verification_requested_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "organizer_profiles" ADD COLUMN "verification_reviewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "organizer_profiles" ADD COLUMN "verification_reviewed_by" uuid;--> statement-breakpoint
ALTER TABLE "organizer_profiles" ADD COLUMN "verification_note" text;--> statement-breakpoint
ALTER TABLE "organizer_profiles" ADD COLUMN "suspended_reason" text;--> statement-breakpoint
ALTER TABLE "system_settings" ADD CONSTRAINT "system_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "system_settings_updated_idx" ON "system_settings" USING btree ("updated_at");--> statement-breakpoint
ALTER TABLE "organizer_profiles" ADD CONSTRAINT "organizer_profiles_verification_reviewed_by_users_id_fk" FOREIGN KEY ("verification_reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "organizer_profiles_verification_idx" ON "organizer_profiles" USING btree ("verification_status","created_at");--> statement-breakpoint
ALTER TABLE "organizer_profiles" ADD CONSTRAINT "organizer_verification_note_len" CHECK ("organizer_profiles"."verification_note" is null or char_length("organizer_profiles"."verification_note") <= 500);--> statement-breakpoint
ALTER TABLE "organizer_profiles" ADD CONSTRAINT "organizer_suspended_reason_len" CHECK ("organizer_profiles"."suspended_reason" is null or char_length("organizer_profiles"."suspended_reason") <= 500);