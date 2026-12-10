CREATE TABLE "boards" (
	"owner_id" text NOT NULL,
	"id" text NOT NULL,
	"title" text NOT NULL,
	"folder_id" text,
	"tag_ids" text[] DEFAULT '{}'::text[] NOT NULL,
	"favorited_at" bigint,
	"trashed_at" bigint,
	"created_at" bigint NOT NULL,
	"content_updated_at" bigint NOT NULL,
	"app_state" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"clocks" jsonb NOT NULL,
	"purged_at" timestamp with time zone,
	"rev" bigint NOT NULL,
	CONSTRAINT "boards_owner_id_id_pk" PRIMARY KEY("owner_id","id")
);
--> statement-breakpoint
CREATE TABLE "elements" (
	"owner_id" text NOT NULL,
	"board_id" text NOT NULL,
	"id" text NOT NULL,
	"version" integer NOT NULL,
	"version_nonce" bigint NOT NULL,
	"is_deleted" boolean NOT NULL,
	"file_id" text,
	"data" jsonb NOT NULL,
	"rev" bigint NOT NULL,
	CONSTRAINT "elements_owner_id_board_id_id_pk" PRIMARY KEY("owner_id","board_id","id")
);
--> statement-breakpoint
CREATE TABLE "files" (
	"owner_id" text NOT NULL,
	"id" text NOT NULL,
	"mime_type" text NOT NULL,
	"size" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"uploaded_at" timestamp with time zone,
	"orphaned_at" timestamp with time zone,
	CONSTRAINT "files_owner_id_id_pk" PRIMARY KEY("owner_id","id")
);
--> statement-breakpoint
CREATE TABLE "folders" (
	"owner_id" text NOT NULL,
	"id" text NOT NULL,
	"name" text NOT NULL,
	"position" double precision NOT NULL,
	"created_at" bigint NOT NULL,
	"clocks" jsonb NOT NULL,
	"deleted_at" timestamp with time zone,
	"rev" bigint NOT NULL,
	CONSTRAINT "folders_owner_id_id_pk" PRIMARY KEY("owner_id","id")
);
--> statement-breakpoint
CREATE TABLE "library_items" (
	"owner_id" text NOT NULL,
	"id" text NOT NULL,
	"data" jsonb NOT NULL,
	"created_at" bigint NOT NULL,
	"deleted_at" timestamp with time zone,
	"rev" bigint NOT NULL,
	CONSTRAINT "library_items_owner_id_id_pk" PRIMARY KEY("owner_id","id")
);
--> statement-breakpoint
CREATE TABLE "sync_state" (
	"user_id" text PRIMARY KEY NOT NULL,
	"rev" bigint DEFAULT 0 NOT NULL,
	"epoch" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tags" (
	"owner_id" text NOT NULL,
	"id" text NOT NULL,
	"name" text NOT NULL,
	"color" text NOT NULL,
	"created_at" bigint NOT NULL,
	"clocks" jsonb NOT NULL,
	"deleted_at" timestamp with time zone,
	"rev" bigint NOT NULL,
	CONSTRAINT "tags_owner_id_id_pk" PRIMARY KEY("owner_id","id")
);
--> statement-breakpoint
ALTER TABLE "boards" ADD CONSTRAINT "boards_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "elements" ADD CONSTRAINT "elements_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "elements" ADD CONSTRAINT "elements_owner_id_board_id_boards_owner_id_id_fk" FOREIGN KEY ("owner_id","board_id") REFERENCES "public"."boards"("owner_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "folders" ADD CONSTRAINT "folders_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "library_items" ADD CONSTRAINT "library_items_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sync_state" ADD CONSTRAINT "sync_state_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tags" ADD CONSTRAINT "tags_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "boards_owner_rev_idx" ON "boards" USING btree ("owner_id","rev");--> statement-breakpoint
CREATE INDEX "elements_owner_rev_idx" ON "elements" USING btree ("owner_id","rev");--> statement-breakpoint
CREATE INDEX "elements_owner_file_idx" ON "elements" USING btree ("owner_id","file_id") WHERE "elements"."file_id" is not null;--> statement-breakpoint
CREATE INDEX "folders_owner_rev_idx" ON "folders" USING btree ("owner_id","rev");--> statement-breakpoint
CREATE INDEX "library_owner_rev_idx" ON "library_items" USING btree ("owner_id","rev");--> statement-breakpoint
CREATE INDEX "tags_owner_rev_idx" ON "tags" USING btree ("owner_id","rev");