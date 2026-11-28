CREATE TABLE "event_categories" (
	"event_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	CONSTRAINT "event_categories_event_id_category_id_pk" PRIMARY KEY("event_id","category_id")
);
--> statement-breakpoint
CREATE TABLE "event_occurrences" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"series_id" uuid,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"capacity" integer NOT NULL,
	"registered_count" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'scheduled' NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"individually_edited" boolean DEFAULT false NOT NULL,
	"cancellation_reason" text,
	"cancelled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_occurrences_status_check" CHECK ("status" in ('scheduled', 'cancelled')),
	CONSTRAINT "event_occurrences_window_check" CHECK ("event_occurrences"."starts_at" < "event_occurrences"."ends_at"),
	CONSTRAINT "event_occurrences_capacity_check" CHECK ("event_occurrences"."capacity" >= 1),
	CONSTRAINT "event_occurrences_count_check" CHECK ("event_occurrences"."registered_count" >= 0 and "event_occurrences"."registered_count" <= "event_occurrences"."capacity")
);
--> statement-breakpoint
CREATE TABLE "event_registrations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"occurrence_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"status" text DEFAULT 'confirmed' NOT NULL,
	"registered_at" timestamp with time zone DEFAULT now() NOT NULL,
	"cancelled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_registrations_status_check" CHECK ("status" in ('confirmed', 'cancelled_by_user', 'cancelled_by_event'))
);
--> statement-breakpoint
CREATE TABLE "event_series" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"rule" jsonb NOT NULL,
	"anchor_at" timestamp with time zone NOT NULL,
	"duration_minutes" integer NOT NULL,
	"timezone" text NOT NULL,
	"materialized_until" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_series_event_id_unique" UNIQUE("event_id"),
	CONSTRAINT "event_series_duration_check" CHECK ("event_series"."duration_minutes" > 0)
);
--> statement-breakpoint
CREATE TABLE "events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organizer_id" uuid NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"format" text DEFAULT 'in_person' NOT NULL,
	"city_id" uuid,
	"venue_text" text,
	"online_url" text,
	"capacity_default" integer NOT NULL,
	"publication_status" text DEFAULT 'draft' NOT NULL,
	"content_locale" text DEFAULT 'fa' NOT NULL,
	"slug" text NOT NULL,
	"timezone" text DEFAULT 'Asia/Tehran' NOT NULL,
	"search_text" text DEFAULT '' NOT NULL,
	"published_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "events_slug_unique" UNIQUE("slug"),
	CONSTRAINT "events_format_check" CHECK ("format" in ('in_person', 'online', 'hybrid')),
	CONSTRAINT "events_status_check" CHECK ("publication_status" in ('draft', 'pending_review', 'published', 'rejected', 'unpublished', 'cancelled')),
	CONSTRAINT "events_locale_check" CHECK ("events"."content_locale" in ('fa', 'en')),
	CONSTRAINT "events_capacity_check" CHECK ("events"."capacity_default" >= 1)
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"type" text NOT NULL,
	"payload" jsonb,
	"read_at" timestamp with time zone,
	"link_path" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "organizer_profiles" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"page_slug" text NOT NULL,
	"display_name" text NOT NULL,
	"bio" text,
	"trust_level" text DEFAULT 'established' NOT NULL,
	"verification_status" text DEFAULT 'verified' NOT NULL,
	"suspended_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organizer_profiles_page_slug_unique" UNIQUE("page_slug"),
	CONSTRAINT "organizer_trust_check" CHECK ("trust_level" in ('new', 'established')),
	CONSTRAINT "organizer_verification_check" CHECK ("verification_status" in ('unverified', 'pending', 'verified', 'rejected'))
);
--> statement-breakpoint
ALTER TABLE "user_profiles" DROP CONSTRAINT "user_profiles_display_name_len";--> statement-breakpoint
ALTER TABLE "users" DROP CONSTRAINT "users_status_check";--> statement-breakpoint
ALTER TABLE "event_categories" ADD CONSTRAINT "event_categories_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_categories" ADD CONSTRAINT "event_categories_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_occurrences" ADD CONSTRAINT "event_occurrences_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_occurrences" ADD CONSTRAINT "event_occurrences_series_id_event_series_id_fk" FOREIGN KEY ("series_id") REFERENCES "public"."event_series"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_registrations" ADD CONSTRAINT "event_registrations_occurrence_id_event_occurrences_id_fk" FOREIGN KEY ("occurrence_id") REFERENCES "public"."event_occurrences"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_registrations" ADD CONSTRAINT "event_registrations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_series" ADD CONSTRAINT "event_series_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_organizer_id_organizer_profiles_user_id_fk" FOREIGN KEY ("organizer_id") REFERENCES "public"."organizer_profiles"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_city_id_cities_id_fk" FOREIGN KEY ("city_id") REFERENCES "public"."cities"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organizer_profiles" ADD CONSTRAINT "organizer_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "event_categories_category_idx" ON "event_categories" USING btree ("category_id");--> statement-breakpoint
CREATE UNIQUE INDEX "event_occurrences_event_start_unique" ON "event_occurrences" USING btree ("event_id","starts_at");--> statement-breakpoint
CREATE INDEX "event_occurrences_start_idx" ON "event_occurrences" USING btree ("starts_at") WHERE "event_occurrences"."status" = 'scheduled';--> statement-breakpoint
CREATE INDEX "event_occurrences_event_idx" ON "event_occurrences" USING btree ("event_id");--> statement-breakpoint
CREATE UNIQUE INDEX "event_registrations_active_unique" ON "event_registrations" USING btree ("occurrence_id","user_id") WHERE "event_registrations"."status" = 'confirmed';--> statement-breakpoint
CREATE INDEX "event_registrations_user_idx" ON "event_registrations" USING btree ("user_id","status");--> statement-breakpoint
CREATE INDEX "event_registrations_occurrence_idx" ON "event_registrations" USING btree ("occurrence_id");--> statement-breakpoint
CREATE INDEX "events_organizer_idx" ON "events" USING btree ("organizer_id");--> statement-breakpoint
CREATE INDEX "events_status_idx" ON "events" USING btree ("publication_status","published_at");--> statement-breakpoint
CREATE INDEX "events_city_idx" ON "events" USING btree ("city_id");--> statement-breakpoint
CREATE INDEX "notifications_user_idx" ON "notifications" USING btree ("user_id","read_at","created_at");--> statement-breakpoint
CREATE INDEX "organizer_profiles_suspended_idx" ON "organizer_profiles" USING btree ("suspended_at");--> statement-breakpoint
ALTER TABLE "user_profiles" ADD CONSTRAINT "user_profiles_display_name_len" CHECK (char_length("user_profiles"."display_name") between 0 and 60);--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_status_check" CHECK ("status" in ('active', 'deactivated', 'suspended', 'deletion_pending', 'deleted'));
-- ===========================================================================
-- Phase 4 hardening that the schema generator cannot express
-- ===========================================================================

-- A series belongs to exactly one event. `event_occurrences.series_id` has its
-- own FK, but nothing at the schema level stopped a row from pointing at a
-- series belonging to a *different* event. The trigger makes the composite rule
-- from ERD.md ("series.event_id must equal occurrence.event_id") a database
-- guarantee, not a service convention.
CREATE OR REPLACE FUNCTION event_occurrence_series_consistency() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.series_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM event_series s WHERE s.id = NEW.series_id AND s.event_id = NEW.event_id
    ) THEN
      RAISE EXCEPTION 'event_occurrences.series_id must belong to the same event';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER event_occurrences_series_check
  BEFORE INSERT OR UPDATE OF series_id, event_id ON event_occurrences
  FOR EACH ROW EXECUTE FUNCTION event_occurrence_series_consistency();
--> statement-breakpoint

-- Discovery sorts and filters on the next scheduled occurrence; this partial
-- index keeps the "published events with an upcoming occurrence" join cheap and
-- mirrors the predicate the public query uses.
CREATE INDEX event_occurrences_upcoming_idx
  ON event_occurrences (event_id, starts_at)
  WHERE status = 'scheduled';
--> statement-breakpoint

-- The active-registration rule is already enforced by the partial unique index
-- `event_registrations_active_unique` on (occurrence_id, user_id); a plain
-- occurrence-level index would wrongly limit an occurrence to one attendee.
