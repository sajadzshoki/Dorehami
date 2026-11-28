CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_user_id" uuid,
	"action" text NOT NULL,
	"target_type" text,
	"target_id" text,
	"metadata" jsonb,
	"ip_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name_fa" text NOT NULL,
	"name_en" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "categories_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "cities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name_fa" text NOT NULL,
	"name_en" text NOT NULL,
	"province" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "cities_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "otp_challenges" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"phone" text NOT NULL,
	"purpose" text NOT NULL,
	"code_hash" text NOT NULL,
	"salt" text NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"max_attempts" integer DEFAULT 5 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone,
	"requester_ip_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "otp_purpose_check" CHECK ("purpose" in ('login', 'password_change', 'account_deletion')),
	CONSTRAINT "otp_attempts_check" CHECK ("otp_challenges"."attempts" >= 0 and "otp_challenges"."attempts" <= "otp_challenges"."max_attempts")
);
--> statement-breakpoint
CREATE TABLE "rate_limits" (
	"bucket" text NOT NULL,
	"key_hash" text NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "rate_limits_bucket_key_hash_window_start_pk" PRIMARY KEY("bucket","key_hash","window_start"),
	CONSTRAINT "rate_limits_count_check" CHECK ("rate_limits"."count" >= 0)
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"user_agent" text,
	"ip_hash" text,
	"idle_expires_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	"revoked_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sessions_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "sessions_window_check" CHECK ("sessions"."idle_expires_at" <= "sessions"."expires_at")
);
--> statement-breakpoint
CREATE TABLE "user_interests" (
	"user_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_interests_user_id_category_id_pk" PRIMARY KEY("user_id","category_id")
);
--> statement-breakpoint
CREATE TABLE "user_profiles" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"display_name" text NOT NULL,
	"bio" text,
	"city_id" uuid,
	"locale_pref" text DEFAULT 'fa' NOT NULL,
	"profile_visibility" text DEFAULT 'participants-only' NOT NULL,
	"attendee_list_visibility" text DEFAULT 'participants-only' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_profiles_locale_check" CHECK ("user_profiles"."locale_pref" in ('fa', 'en')),
	CONSTRAINT "user_profiles_visibility_check" CHECK ("profile_visibility" in ('public', 'participants-only', 'hidden')),
	CONSTRAINT "user_profiles_attendee_visibility_check" CHECK ("attendee_list_visibility" in ('public', 'participants-only', 'hidden')),
	CONSTRAINT "user_profiles_display_name_len" CHECK (char_length("user_profiles"."display_name") between 0 and 60),
	CONSTRAINT "user_profiles_bio_len" CHECK ("user_profiles"."bio" is null or char_length("user_profiles"."bio") <= 500)
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"phone" text,
	"password_hash" text,
	"status" text DEFAULT 'active' NOT NULL,
	"is_platform_admin" boolean DEFAULT false NOT NULL,
	"onboarded_at" timestamp with time zone,
	"last_login_at" timestamp with time zone,
	"deletion_requested_at" timestamp with time zone,
	"anonymized_at" timestamp with time zone,
	"suspended_at" timestamp with time zone,
	"suspended_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_status_check" CHECK ("status" in ('active', 'deactivated', 'suspended', 'deletion_pending', 'deleted')),
	CONSTRAINT "users_deleted_has_no_phone" CHECK (("users"."status" <> 'deleted' or "users"."phone" is null))
);
--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_interests" ADD CONSTRAINT "user_interests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_interests" ADD CONSTRAINT "user_interests_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_city_id_cities_id_fk" FOREIGN KEY ("city_id") REFERENCES "public"."cities"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_actor_idx" ON "audit_logs" USING btree ("actor_user_id");--> statement-breakpoint
CREATE INDEX "audit_target_idx" ON "audit_logs" USING btree ("target_type","target_id");--> statement-breakpoint
CREATE INDEX "audit_created_idx" ON "audit_logs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "categories_active_idx" ON "categories" USING btree ("is_active","sort_order");--> statement-breakpoint
CREATE INDEX "cities_active_idx" ON "cities" USING btree ("is_active","sort_order");--> statement-breakpoint
CREATE INDEX "otp_phone_purpose_idx" ON "otp_challenges" USING btree ("phone","purpose","created_at");--> statement-breakpoint
CREATE INDEX "otp_expiry_idx" ON "otp_challenges" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "rate_limits_window_idx" ON "rate_limits" USING btree ("window_start");--> statement-breakpoint
CREATE INDEX "sessions_user_idx" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "sessions_expiry_idx" ON "sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "user_interests_category_idx" ON "user_interests" USING btree ("category_id");--> statement-breakpoint
CREATE INDEX "user_profiles_city_idx" ON "user_profiles" USING btree ("city_id");--> statement-breakpoint
CREATE UNIQUE INDEX "users_phone_unique" ON "users" USING btree ("phone") WHERE "users"."phone" is not null;--> statement-breakpoint
CREATE INDEX "users_status_idx" ON "users" USING btree ("status");
-- ===========================================================================
-- Phase 3 hardening that the schema generator cannot express
-- ===========================================================================

-- Audit log is append-only at the database level, not only in application code
-- (ADR-0016, DOMAIN-MODEL §9). A trigger is used because it also covers a
-- mistake made through the ORM or psql, which a missing repository method does
-- not. `SECURITY INVOKER` keeps the caller's privileges.
CREATE OR REPLACE FUNCTION audit_logs_reject_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER audit_logs_no_update
  BEFORE UPDATE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION audit_logs_reject_mutation();
--> statement-breakpoint
CREATE TRIGGER audit_logs_no_delete
  BEFORE DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION audit_logs_reject_mutation();
--> statement-breakpoint

-- Defence in depth for "one active challenge per phone+purpose"
-- (DOMAIN-MODEL §1): the service consumes the previous challenge and creates the
-- new one in a single transaction, but a partial unique index means a race can
-- never leave two live codes for the same number and purpose.
CREATE UNIQUE INDEX otp_one_active_per_phone_purpose
  ON otp_challenges (phone, purpose)
  WHERE consumed_at IS NULL;
--> statement-breakpoint

-- NOTE: `users_phone_unique` (partial, phone IS NOT NULL) already covers phone
-- reuse: a deleted account has phone = NULL (enforced by
-- users_deleted_has_no_phone), so its old number is free for a new account while
-- two live accounts can never share one. No second index is needed.

-- ===========================================================================
-- Reference data: the category taxonomy and the launch cities.
--
-- These are catalog rows the product already renders (app/config/categories.ts,
-- app/data/events.ts). They are stable, public reference data, not fabricated
-- user content: ids are derived from the slug so they are deterministic and a
-- later locale-name edit is an UPDATE, not a re-keying of interests.
-- ===========================================================================
INSERT INTO categories (id, slug, name_fa, name_en, sort_order) VALUES
  ('11111111-0000-4000-8000-000000000001', 'music',    'موسیقی',        'Music',    1),
  ('11111111-0000-4000-8000-000000000002', 'outdoors', 'طبیعت‌گردی',    'Outdoors', 2),
  ('11111111-0000-4000-8000-000000000003', 'learning', 'یادگیری',       'Learning', 3),
  ('11111111-0000-4000-8000-000000000004', 'food',     'دورهمی غذا',    'Food',     4),
  ('11111111-0000-4000-8000-000000000005', 'tech',     'فناوری',        'Tech',     5),
  ('11111111-0000-4000-8000-000000000006', 'culture',  'فرهنگ و هنر',   'Culture',  6),
  ('11111111-0000-4000-8000-000000000007', 'sport',    'ورزش',          'Sport',    7),
  ('11111111-0000-4000-8000-000000000008', 'craft',    'دست‌سازه',      'Craft',    8)
ON CONFLICT (slug) DO NOTHING;
--> statement-breakpoint

INSERT INTO cities (id, slug, name_fa, name_en, province, sort_order) VALUES
  ('22222222-0000-4000-8000-000000000001', 'tehran',       'تهران',        'Tehran',       'تهران',      1),
  ('22222222-0000-4000-8000-000000000002', 'karaj',        'کرج',          'Karaj',        'البرز',      2),
  ('22222222-0000-4000-8000-000000000003', 'isfahan',      'اصفهان',       'Isfahan',      'اصفهان',     3),
  ('22222222-0000-4000-8000-000000000004', 'mashhad',      'مشهد',         'Mashhad',      'خراسان رضوی', 4),
  ('22222222-0000-4000-8000-000000000005', 'shiraz',       'شیراز',        'Shiraz',       'فارس',       5),
  ('22222222-0000-4000-8000-000000000006', 'tabriz',       'تبریز',        'Tabriz',       'آذربایجان شرقی', 6),
  ('22222222-0000-4000-8000-000000000007', 'rasht',        'رشت',          'Rasht',        'گیلان',      7),
  ('22222222-0000-4000-8000-000000000008', 'yazd',         'یزد',          'Yazd',         'یزد',        8)
ON CONFLICT (slug) DO NOTHING;
