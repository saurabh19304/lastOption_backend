CREATE TYPE "public"."admin_role" AS ENUM('founder', 'editor');--> statement-breakpoint
CREATE TYPE "public"."diagram_render_mode" AS ENUM('line-art', 'framed-paper', 'themed-svg');--> statement-breakpoint
CREATE TYPE "public"."feedback_category" AS ENUM('wrong-answer', 'missing-pyq', 'bug', 'feature', 'contact');--> statement-breakpoint
CREATE TYPE "public"."feedback_status" AS ENUM('open', 'resolved', 'dismissed');--> statement-breakpoint
CREATE TYPE "public"."listing_slot" AS ENUM('popular_now', 'recently_indexed', 'featured_hub');--> statement-breakpoint
CREATE TYPE "public"."media_purpose" AS ENUM('diagram', 'pyq-scan', 'pyq-pdf');--> statement-breakpoint
CREATE TYPE "public"."media_status" AS ENUM('pending', 'attached', 'orphaned');--> statement-breakpoint
CREATE TYPE "public"."mst_tag" AS ENUM('MST-1', 'MST-2', 'End-Sem');--> statement-breakpoint
CREATE TYPE "public"."publish_status" AS ENUM('draft', 'published', 'archived');--> statement-breakpoint
CREATE TABLE "admin_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "admin_sessions_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "admin_users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"password_hash" text NOT NULL,
	"role" "admin_role" DEFAULT 'founder' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"last_login_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "admin_users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_id" uuid,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" text NOT NULL,
	"diff_summary" jsonb,
	"ip_address" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "branches" (
	"slug" text PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"sort_order" smallint DEFAULT 0 NOT NULL,
	"is_canonical_first_year" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "subject_offerings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"subject_id" uuid NOT NULL,
	"branch_slug" text NOT NULL,
	"semester" smallint NOT NULL,
	"is_canonical" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "subjects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"code" text NOT NULL,
	"title" text NOT NULL,
	"canonical_branch_slug" text NOT NULL,
	"canonical_semester" smallint NOT NULL,
	"group_tag" text,
	"is_elective" boolean DEFAULT false NOT NULL,
	"elective_group" text,
	"credits" smallint DEFAULT 4 NOT NULL,
	"scheme_theory_marks" smallint DEFAULT 70 NOT NULL,
	"scheme_mid_sem_marks" smallint DEFAULT 20 NOT NULL,
	"scheme_quiz_marks" smallint DEFAULT 10 NOT NULL,
	"status" "publish_status" DEFAULT 'draft' NOT NULL,
	"papers_checked" integer DEFAULT 0 NOT NULL,
	"repeat_rate_percent" smallint DEFAULT 0 NOT NULL,
	"entity_summary" text DEFAULT '' NOT NULL,
	"last_verified_at" timestamp with time zone,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subjects_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "unit_weightages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"subject_id" uuid NOT NULL,
	"unit_number" smallint NOT NULL,
	"title" text NOT NULL,
	"marks_asked" smallint DEFAULT 0 NOT NULL,
	"weight_percent" smallint DEFAULT 20 NOT NULL,
	"repeat_percent" smallint DEFAULT 0 NOT NULL,
	"est_study_minutes" smallint DEFAULT 45 NOT NULL,
	"mst_tag" "mst_tag" NOT NULL,
	"syllabus_topics" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"high_repeat_topics" jsonb DEFAULT '[]'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "diagrams" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"subject_id" uuid NOT NULL,
	"question_id" uuid,
	"pyq_solved_item_id" uuid,
	"title" text NOT NULL,
	"caption" text NOT NULL,
	"alt" text NOT NULL,
	"storage_key" text,
	"public_url" text,
	"svg_markup" text,
	"render_mode" "diagram_render_mode" DEFAULT 'line-art' NOT NULL,
	"aspect_ratio" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"subject_id" uuid NOT NULL,
	"unit_number" smallint NOT NULL,
	"marks" smallint NOT NULL,
	"asked_count" smallint DEFAULT 1 NOT NULL,
	"est_minutes" smallint DEFAULT 15 NOT NULL,
	"sessions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"question_text" text NOT NULL,
	"answer_points" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"hinglish_points" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"exam_formula_or_key" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "revision_blocks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"subject_id" uuid NOT NULL,
	"unit_number" smallint NOT NULL,
	"heading" text NOT NULL,
	"bullets" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"formulas" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "exam_timetable_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"branch_slug" text NOT NULL,
	"semester" smallint NOT NULL,
	"subject_id" uuid,
	"subject_code" text NOT NULL,
	"subject_title" text NOT NULL,
	"exam_date" timestamp with time zone NOT NULL,
	"session_time" text NOT NULL,
	"exam_cycle" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "featured_listings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slot" "listing_slot" NOT NULL,
	"subject_id" uuid NOT NULL,
	"custom_badge" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "feedback_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"category" "feedback_category" NOT NULL,
	"status" "feedback_status" DEFAULT 'open' NOT NULL,
	"subject_id" uuid,
	"subject_code" text,
	"branch_slug" text,
	"semester" smallint,
	"message" text NOT NULL,
	"reporter_email" text,
	"page_url" text,
	"ip_hash" text,
	"admin_note" text,
	"resolved_by" uuid,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "media_assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"storage_key" text NOT NULL,
	"public_url" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"purpose" "media_purpose" NOT NULL,
	"uploaded_by" uuid,
	"status" "media_status" DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "media_assets_storage_key_unique" UNIQUE("storage_key")
);
--> statement-breakpoint
CREATE TABLE "pyq_papers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"subject_id" uuid NOT NULL,
	"session_slug" text NOT NULL,
	"session_label" text NOT NULL,
	"year" smallint NOT NULL,
	"paper_code" text NOT NULL,
	"pdf_storage_key" text,
	"pdf_public_url" text,
	"page_images" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" "publish_status" DEFAULT 'draft' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pyq_solved_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"paper_id" uuid NOT NULL,
	"q_no" text NOT NULL,
	"unit_number" smallint NOT NULL,
	"marks" smallint NOT NULL,
	"question_text" text NOT NULL,
	"solution_steps" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"exam_tip" text,
	"sort_order" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "admin_sessions" ADD CONSTRAINT "admin_sessions_user_id_admin_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."admin_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_admin_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."admin_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subject_offerings" ADD CONSTRAINT "subject_offerings_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subject_offerings" ADD CONSTRAINT "subject_offerings_branch_slug_branches_slug_fk" FOREIGN KEY ("branch_slug") REFERENCES "public"."branches"("slug") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subjects" ADD CONSTRAINT "subjects_canonical_branch_slug_branches_slug_fk" FOREIGN KEY ("canonical_branch_slug") REFERENCES "public"."branches"("slug") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "unit_weightages" ADD CONSTRAINT "unit_weightages_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "diagrams" ADD CONSTRAINT "diagrams_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "diagrams" ADD CONSTRAINT "diagrams_question_id_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."questions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "diagrams" ADD CONSTRAINT "diagrams_pyq_solved_item_id_pyq_solved_items_id_fk" FOREIGN KEY ("pyq_solved_item_id") REFERENCES "public"."pyq_solved_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questions" ADD CONSTRAINT "questions_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "revision_blocks" ADD CONSTRAINT "revision_blocks_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exam_timetable_entries" ADD CONSTRAINT "exam_timetable_entries_branch_slug_branches_slug_fk" FOREIGN KEY ("branch_slug") REFERENCES "public"."branches"("slug") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exam_timetable_entries" ADD CONSTRAINT "exam_timetable_entries_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "featured_listings" ADD CONSTRAINT "featured_listings_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_items" ADD CONSTRAINT "feedback_items_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feedback_items" ADD CONSTRAINT "feedback_items_resolved_by_admin_users_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."admin_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_uploaded_by_admin_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."admin_users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pyq_papers" ADD CONSTRAINT "pyq_papers_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pyq_solved_items" ADD CONSTRAINT "pyq_solved_items_paper_id_pyq_papers_id_fk" FOREIGN KEY ("paper_id") REFERENCES "public"."pyq_papers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "admin_sessions_user_id_idx" ON "admin_sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "admin_sessions_expires_at_idx" ON "admin_sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "audit_logs_entity_idx" ON "audit_logs" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "subject_offerings_unique_idx" ON "subject_offerings" USING btree ("subject_id","branch_slug","semester");--> statement-breakpoint
CREATE INDEX "subjects_branch_sem_status_idx" ON "subjects" USING btree ("canonical_branch_slug","canonical_semester","status");--> statement-breakpoint
CREATE UNIQUE INDEX "unit_weightages_subject_unit_idx" ON "unit_weightages" USING btree ("subject_id","unit_number");--> statement-breakpoint
CREATE INDEX "diagrams_question_id_idx" ON "diagrams" USING btree ("question_id");--> statement-breakpoint
CREATE INDEX "diagrams_pyq_solved_item_id_idx" ON "diagrams" USING btree ("pyq_solved_item_id");--> statement-breakpoint
CREATE INDEX "questions_subject_unit_asked_idx" ON "questions" USING btree ("subject_id","unit_number","asked_count");--> statement-breakpoint
CREATE INDEX "exam_timetable_branch_sem_date_idx" ON "exam_timetable_entries" USING btree ("branch_slug","semester","exam_date");--> statement-breakpoint
CREATE UNIQUE INDEX "featured_listings_slot_subject_idx" ON "featured_listings" USING btree ("slot","subject_id");--> statement-breakpoint
CREATE INDEX "feedback_items_status_created_idx" ON "feedback_items" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "media_assets_status_created_idx" ON "media_assets" USING btree ("status","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "pyq_papers_subject_session_idx" ON "pyq_papers" USING btree ("subject_id","session_slug");--> statement-breakpoint
CREATE INDEX "pyq_solved_items_paper_sort_idx" ON "pyq_solved_items" USING btree ("paper_id","sort_order");