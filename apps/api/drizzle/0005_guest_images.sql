ALTER TABLE "files" ADD COLUMN "room_id" text;--> statement-breakpoint
ALTER TABLE "files" ADD COLUMN "guest_upload" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "rooms" ADD COLUMN "guest_images" boolean DEFAULT false NOT NULL;