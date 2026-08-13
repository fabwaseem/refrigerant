CREATE TYPE "public"."analysis_status" AS ENUM('draft', 'submitted', 'accepted', 'rejected', 'superseded');--> statement-breakpoint
CREATE TYPE "public"."container_status" AS ENUM('empty', 'in_use', 'in_transfer', 'stored', 'in_transit', 'sampled', 'dispatched', 'at_destruction', 'closed', 'damaged');--> statement-breakpoint
CREATE TYPE "public"."container_type" AS ENUM('recovery_cylinder', 'transport_cylinder', 'storage_cylinder', 'drum', 'aggregation_tank', 'destruction_feed');--> statement-breakpoint
CREATE TYPE "public"."destruction_status" AS ENUM('draft', 'pending_certificate', 'approved', 'locked');--> statement-breakpoint
CREATE TYPE "public"."document_type" AS ENUM('equipment_photo', 'nameplate_photo', 'recovery_photo', 'attestation', 'weight_ticket', 'calibration_certificate', 'transport_document', 'lab_report', 'lab_accreditation', 'facility_permit', 'facility_validation', 'destruction_certificate', 'exception_evidence', 'other');--> statement-breakpoint
CREATE TYPE "public"."entity_status" AS ENUM('active', 'suspended', 'closed');--> statement-breakpoint
CREATE TYPE "public"."evidence_status" AS ENUM('active', 'superseded', 'quarantined');--> statement-breakpoint
CREATE TYPE "public"."exception_severity" AS ENUM('informational', 'warning', 'material', 'blocking');--> statement-breakpoint
CREATE TYPE "public"."exception_status" AS ENUM('open', 'assigned', 'under_review', 'resolved', 'void');--> statement-breakpoint
CREATE TYPE "public"."material_event_status" AS ENUM('draft', 'posted', 'voided');--> statement-breakpoint
CREATE TYPE "public"."material_event_type" AS ENUM('recovery_input', 'receipt', 'weigh', 'transfer', 'consolidation', 'split', 'relocation', 'sample_withdrawal', 'leakage', 'adjustment', 'dispatch', 'receipt_at_destruction', 'destruction_feed', 'correction');--> statement-breakpoint
CREATE TYPE "public"."member_status" AS ENUM('active', 'revoked');--> statement-breakpoint
CREATE TYPE "public"."organisation_type" AS ENUM('proponent', 'collection_partner', 'aggregation_facility', 'laboratory', 'transporter', 'destruction_facility', 'verifier');--> statement-breakpoint
CREATE TYPE "public"."project_role" AS ENUM('admin', 'project_manager', 'technician', 'facility_operator', 'laboratory', 'destruction_facility', 'verifier');--> statement-breakpoint
CREATE TYPE "public"."project_status" AS ENUM('draft', 'active', 'suspended', 'reporting', 'verification', 'closed');--> statement-breakpoint
CREATE TYPE "public"."recovery_activity" AS ENUM('service', 'decommissioning');--> statement-breakpoint
CREATE TYPE "public"."recovery_status" AS ENUM('draft', 'submitted', 'under_review', 'accepted', 'rejected', 'corrected', 'voided');--> statement-breakpoint
CREATE TYPE "public"."refrigerant_category" AS ENUM('hfc', 'hcfc', 'cfc', 'blend');--> statement-breakpoint
CREATE TYPE "public"."reporting_period_status" AS ENUM('open', 'under_review', 'locked', 'submitted', 'verified');--> statement-breakpoint
CREATE TYPE "public"."resolution_type" AS ENUM('corrected_source_record', 'approved_loss', 'accepted_with_justification', 'voided_transaction');--> statement-breakpoint
CREATE TYPE "public"."sample_status" AS ENUM('created', 'collected', 'in_transit', 'at_lab', 'analysed', 'accepted', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."shipment_status" AS ENUM('draft', 'in_transit', 'received', 'closed');--> statement-breakpoint
CREATE TABLE "account" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" text PRIMARY KEY NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" text NOT NULL,
	"active_project_id" uuid,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"organisation_id" uuid,
	"status" "entity_status" DEFAULT 'active' NOT NULL,
	"last_login_at" timestamp with time zone,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "organisation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"legal_name" text NOT NULL,
	"trading_name" text,
	"organisation_type" "organisation_type" NOT NULL,
	"registration_number" text,
	"country" text NOT NULL,
	"address" text,
	"contact_name" text,
	"contact_email" text,
	"status" "entity_status" DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text
);
--> statement-breakpoint
CREATE TABLE "project" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_code" text NOT NULL,
	"project_name" text NOT NULL,
	"proponent_organisation_id" uuid NOT NULL,
	"methodology" text NOT NULL,
	"methodology_version" text NOT NULL,
	"country" text NOT NULL,
	"start_date" date,
	"end_date" date,
	"status" "project_status" DEFAULT 'draft' NOT NULL,
	"default_unit" text DEFAULT 'kg' NOT NULL,
	"reporting_timezone" text DEFAULT 'UTC' NOT NULL,
	"project_manager_id" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	CONSTRAINT "project_project_code_unique" UNIQUE("project_code"),
	CONSTRAINT "project_dates_ordered" CHECK ("project"."end_date" IS NULL OR "project"."end_date" >= "project"."start_date")
);
--> statement-breakpoint
CREATE TABLE "project_config" (
	"project_id" uuid PRIMARY KEY NOT NULL,
	"tolerance_receipt_kg" numeric(14, 3) DEFAULT '0.500' NOT NULL,
	"tolerance_transfer_kg" numeric(14, 3) DEFAULT '0.300' NOT NULL,
	"tolerance_shipment_percent" numeric(6, 3) DEFAULT '0.250' NOT NULL,
	"tolerance_composition_percent" numeric(6, 3) DEFAULT '2.000' NOT NULL,
	"severity_material_multiplier" numeric(6, 2) DEFAULT '2.00' NOT NULL,
	"severity_blocking_multiplier" numeric(6, 2) DEFAULT '5.00' NOT NULL,
	"require_equipment_photo" boolean DEFAULT true NOT NULL,
	"require_nameplate_photo" boolean DEFAULT true NOT NULL,
	"require_weighing_photo" boolean DEFAULT false NOT NULL,
	"require_scale_calibration" boolean DEFAULT false NOT NULL,
	"require_attestation" boolean DEFAULT true NOT NULL,
	"block_over_capacity" boolean DEFAULT true NOT NULL,
	"target_provenance_tier" text,
	"retention_years" integer,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" text
);
--> statement-breakpoint
CREATE TABLE "project_member" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"role" "project_role" NOT NULL,
	"status" "member_status" DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	CONSTRAINT "project_member_unique" UNIQUE("project_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "reporting_period" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"period_start" date NOT NULL,
	"period_end" date NOT NULL,
	"status" "reporting_period_status" DEFAULT 'open' NOT NULL,
	"locked_at" timestamp with time zone,
	"locked_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "period_dates_ordered" CHECK ("reporting_period"."period_end" > "reporting_period"."period_start")
);
--> statement-breakpoint
CREATE TABLE "technician" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text,
	"organisation_id" uuid NOT NULL,
	"full_name" text NOT NULL,
	"technician_reference" text NOT NULL,
	"licence_reference" text,
	"licence_expiry" date,
	"phone" text,
	"email" text,
	"status" "entity_status" DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "technician_reference_unique" UNIQUE("organisation_id","technician_reference")
);
--> statement-breakpoint
CREATE TABLE "collection_point" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"organisation_id" uuid,
	"name" text NOT NULL,
	"site_reference" text NOT NULL,
	"address" text,
	"latitude" numeric(9, 6),
	"longitude" numeric(9, 6),
	"country" text,
	"site_type" text,
	"contact_person" text,
	"status" "entity_status" DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	CONSTRAINT "collection_point_reference_unique" UNIQUE("project_id","site_reference")
);
--> statement-breakpoint
CREATE TABLE "container" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"container_code" text NOT NULL,
	"qr_token" text NOT NULL,
	"owner_organisation_id" uuid,
	"container_type" "container_type" NOT NULL,
	"serial_number" text,
	"tare_weight" numeric(14, 3) NOT NULL,
	"tare_weight_unit" text DEFAULT 'kg' NOT NULL,
	"maximum_capacity" numeric(14, 3) NOT NULL,
	"capacity_unit" text DEFAULT 'kg' NOT NULL,
	"current_location_id" uuid,
	"current_holder_org_id" uuid,
	"status" "container_status" DEFAULT 'empty' NOT NULL,
	"commissioning_date" date,
	"last_inspection_date" date,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	CONSTRAINT "container_qr_token_unique" UNIQUE("qr_token"),
	CONSTRAINT "container_code_unique" UNIQUE("project_id","container_code"),
	CONSTRAINT "container_tare_positive" CHECK ("container"."tare_weight" > 0),
	CONSTRAINT "container_capacity_positive" CHECK ("container"."maximum_capacity" > 0)
);
--> statement-breakpoint
CREATE TABLE "destruction_facility" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organisation_id" uuid NOT NULL,
	"facility_name" text NOT NULL,
	"address" text,
	"country" text NOT NULL,
	"permit_reference" text,
	"permit_expiry" date,
	"destruction_technology" text,
	"dre" numeric(7, 4),
	"validation_status" text,
	"validation_date" date,
	"status" "entity_status" DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "equipment" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"collection_point_id" uuid NOT NULL,
	"equipment_reference" text NOT NULL,
	"equipment_type" text NOT NULL,
	"manufacturer" text,
	"model" text,
	"serial_number" text,
	"nameplate_refrigerant_id" uuid,
	"nameplate_charge" numeric(14, 3),
	"charge_unit" text DEFAULT 'kg' NOT NULL,
	"operational_status" text,
	"service_reason" text,
	"status" "entity_status" DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	CONSTRAINT "equipment_reference_unique" UNIQUE("project_id","equipment_reference"),
	CONSTRAINT "equipment_charge_positive" CHECK ("equipment"."nameplate_charge" IS NULL OR "equipment"."nameplate_charge" > 0)
);
--> statement-breakpoint
CREATE TABLE "refrigerant" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"refrigerant_code" text NOT NULL,
	"refrigerant_name" text NOT NULL,
	"category" "refrigerant_category" NOT NULL,
	"gwp" numeric(10, 2) NOT NULL,
	"eligible" boolean DEFAULT true NOT NULL,
	"methodology_version" text NOT NULL,
	"effective_from" date,
	"effective_to" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "refrigerant_code_version_unique" UNIQUE("refrigerant_code","methodology_version"),
	CONSTRAINT "refrigerant_gwp_non_negative" CHECK ("refrigerant"."gwp" >= 0)
);
--> statement-breakpoint
CREATE TABLE "attestation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"recovery_event_id" uuid NOT NULL,
	"attestation_type" text NOT NULL,
	"attestation_version" text NOT NULL,
	"declaration_text_version" text NOT NULL,
	"signed_by" text,
	"signed_by_name" text NOT NULL,
	"signed_at" timestamp with time zone NOT NULL,
	"signature_data" text,
	"evidence_file_id" uuid
);
--> statement-breakpoint
CREATE TABLE "container_weighing" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"container_id" uuid NOT NULL,
	"event_id" uuid,
	"gross_weight" numeric(14, 3) NOT NULL,
	"tare_weight" numeric(14, 3) NOT NULL,
	"calculated_net_weight" numeric(14, 3) NOT NULL,
	"weight_unit" text DEFAULT 'kg' NOT NULL,
	"scale_reference" text,
	"scale_calibration_reference" text,
	"measured_at" timestamp with time zone NOT NULL,
	"measured_by" text,
	"measured_by_name" text,
	"evidence_file_id" uuid,
	CONSTRAINT "weighing_net_is_gross_minus_tare" CHECK ("container_weighing"."calculated_net_weight" = "container_weighing"."gross_weight" - "container_weighing"."tare_weight"),
	CONSTRAINT "weighing_gross_non_negative" CHECK ("container_weighing"."gross_weight" >= 0)
);
--> statement-breakpoint
CREATE TABLE "material_event" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_reference" text NOT NULL,
	"project_id" uuid NOT NULL,
	"reporting_period_id" uuid,
	"event_type" "material_event_type" NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"location_id" uuid,
	"performed_by" text,
	"operator_name" text,
	"source_reference" text,
	"notes" text,
	"status" "material_event_status" DEFAULT 'draft' NOT NULL,
	"posted_at" timestamp with time zone,
	"reverses_event_id" uuid,
	"voided_at" timestamp with time zone,
	"voided_by" text,
	"void_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	CONSTRAINT "material_event_reference_unique" UNIQUE("project_id","event_reference")
);
--> statement-breakpoint
CREATE TABLE "material_movement" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"line_number" integer NOT NULL,
	"source_container_id" uuid,
	"destination_container_id" uuid,
	"quantity" numeric(14, 3) NOT NULL,
	"unit" text DEFAULT 'kg' NOT NULL,
	"loss_quantity" numeric(14, 3) DEFAULT '0' NOT NULL,
	"loss_reason" text,
	"refrigerant_id" uuid,
	"recovery_event_id" uuid,
	CONSTRAINT "movement_line_unique" UNIQUE("event_id","line_number"),
	CONSTRAINT "movement_touches_a_container" CHECK ("material_movement"."source_container_id" IS NOT NULL OR "material_movement"."destination_container_id" IS NOT NULL),
	CONSTRAINT "movement_source_not_destination" CHECK ("material_movement"."source_container_id" IS DISTINCT FROM "material_movement"."destination_container_id"),
	CONSTRAINT "movement_quantity_non_negative" CHECK ("material_movement"."quantity" >= 0),
	CONSTRAINT "movement_loss_non_negative" CHECK ("material_movement"."loss_quantity" >= 0)
);
--> statement-breakpoint
CREATE TABLE "recovery_event" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"recovery_reference" text NOT NULL,
	"project_id" uuid NOT NULL,
	"reporting_period_id" uuid,
	"equipment_id" uuid NOT NULL,
	"collection_point_id" uuid NOT NULL,
	"technician_id" uuid NOT NULL,
	"recovery_started_at" timestamp with time zone,
	"recovery_completed_at" timestamp with time zone NOT NULL,
	"latitude" numeric(9, 6),
	"longitude" numeric(9, 6),
	"refrigerant_id" uuid,
	"quantity_recovered" numeric(14, 3) NOT NULL,
	"quantity_unit" text DEFAULT 'kg' NOT NULL,
	"destination_container_id" uuid NOT NULL,
	"activity" "recovery_activity" NOT NULL,
	"service_reason" text,
	"reuse_confirmation" boolean DEFAULT false NOT NULL,
	"existing_incentive_confirmation" boolean,
	"provenance_tier" text,
	"status" "recovery_status" DEFAULT 'draft' NOT NULL,
	"submitted_at" timestamp with time zone,
	"submitted_by" text,
	"reviewed_at" timestamp with time zone,
	"reviewed_by" text,
	"material_event_id" uuid,
	"voided_at" timestamp with time zone,
	"void_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	CONSTRAINT "recovery_reference_unique" UNIQUE("project_id","recovery_reference"),
	CONSTRAINT "recovery_quantity_positive" CHECK ("recovery_event"."quantity_recovered" > 0)
);
--> statement-breakpoint
CREATE TABLE "destruction_event" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"destruction_reference" text NOT NULL,
	"project_id" uuid NOT NULL,
	"reporting_period_id" uuid,
	"destruction_facility_id" uuid NOT NULL,
	"shipment_id" uuid,
	"lab_analysis_id" uuid,
	"destruction_date" timestamp with time zone NOT NULL,
	"batch_reference" text,
	"feed_quantity" numeric(14, 3) DEFAULT '0' NOT NULL,
	"eligible_quantity" numeric(14, 3) DEFAULT '0' NOT NULL,
	"destroyed_quantity" numeric(14, 3) DEFAULT '0' NOT NULL,
	"residual_quantity" numeric(14, 3) DEFAULT '0' NOT NULL,
	"quantity_unit" text DEFAULT 'kg' NOT NULL,
	"destruction_efficiency" numeric(7, 4),
	"certificate_reference" text,
	"status" "destruction_status" DEFAULT 'draft' NOT NULL,
	"approved_by" text,
	"approved_at" timestamp with time zone,
	"locked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	CONSTRAINT "destruction_reference_unique" UNIQUE("project_id","destruction_reference"),
	CONSTRAINT "destroyed_within_eligible" CHECK ("destruction_event"."destroyed_quantity" <= "destruction_event"."eligible_quantity"),
	CONSTRAINT "eligible_within_feed" CHECK ("destruction_event"."eligible_quantity" <= "destruction_event"."feed_quantity"),
	CONSTRAINT "destruction_quantities_non_negative" CHECK ("destruction_event"."feed_quantity" >= 0)
);
--> statement-breakpoint
CREATE TABLE "lab_analysis" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sample_id" uuid NOT NULL,
	"laboratory_organisation_id" uuid,
	"laboratory_report_number" text,
	"analysis_date" date,
	"analysis_method" text,
	"accreditation_status" text,
	"effective_gwp" numeric(10, 2),
	"moisture_result_ppm" numeric(10, 2),
	"residue_result_percent" numeric(6, 3),
	"eligible_mass_percent" numeric(6, 3),
	"result_status" "analysis_status" DEFAULT 'draft' NOT NULL,
	"deviations" text,
	"report_file_id" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	"supersedes_id" uuid,
	"accepted_at" timestamp with time zone,
	"accepted_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	CONSTRAINT "eligible_mass_is_a_percentage" CHECK ("lab_analysis"."eligible_mass_percent" IS NULL OR ("lab_analysis"."eligible_mass_percent" >= 0 AND "lab_analysis"."eligible_mass_percent" <= 100))
);
--> statement-breakpoint
CREATE TABLE "lab_component" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lab_analysis_id" uuid NOT NULL,
	"refrigerant_id" uuid,
	"species_code" text NOT NULL,
	"concentration_percent" numeric(6, 3) NOT NULL,
	CONSTRAINT "concentration_is_a_percentage" CHECK ("lab_component"."concentration_percent" >= 0 AND "lab_component"."concentration_percent" <= 100)
);
--> statement-breakpoint
CREATE TABLE "sample" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sample_reference" text NOT NULL,
	"project_id" uuid NOT NULL,
	"source_container_id" uuid NOT NULL,
	"sample_quantity" numeric(14, 3),
	"sampled_at" timestamp with time zone NOT NULL,
	"sampled_by" text,
	"sampled_by_name" text,
	"laboratory_organisation_id" uuid,
	"sampling_method" text,
	"seal_reference" text,
	"status" "sample_status" DEFAULT 'created' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	CONSTRAINT "sample_reference_unique" UNIQUE("project_id","sample_reference")
);
--> statement-breakpoint
CREATE TABLE "shipment" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"shipment_reference" text NOT NULL,
	"project_id" uuid NOT NULL,
	"origin_organisation_id" uuid,
	"destination_facility_id" uuid NOT NULL,
	"transporter_organisation_id" uuid,
	"dispatch_date" timestamp with time zone,
	"receipt_date" timestamp with time zone,
	"status" "shipment_status" DEFAULT 'draft' NOT NULL,
	"transport_document_reference" text,
	"vehicle_reference" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	CONSTRAINT "shipment_reference_unique" UNIQUE("project_id","shipment_reference")
);
--> statement-breakpoint
CREATE TABLE "shipment_line" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"shipment_id" uuid NOT NULL,
	"container_id" uuid NOT NULL,
	"dispatch_gross_weight" numeric(14, 3),
	"dispatch_net_weight" numeric(14, 3) NOT NULL,
	"received_gross_weight" numeric(14, 3),
	"received_net_weight" numeric(14, 3),
	"weight_unit" text DEFAULT 'kg' NOT NULL,
	CONSTRAINT "shipment_line_unique" UNIQUE("shipment_id","container_id"),
	CONSTRAINT "shipment_dispatch_non_negative" CHECK ("shipment_line"."dispatch_net_weight" >= 0)
);
--> statement-breakpoint
CREATE TABLE "audit_event" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor_user_id" text,
	"actor_label" text NOT NULL,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" text NOT NULL,
	"previous_value" jsonb,
	"new_value" jsonb,
	"reason" text,
	"ip_address" text,
	"user_agent" text
);
--> statement-breakpoint
CREATE TABLE "evidence_file" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"document_type" "document_type" NOT NULL,
	"filename" text NOT NULL,
	"storage_key" text NOT NULL,
	"mime_type" text NOT NULL,
	"file_size" bigint NOT NULL,
	"checksum_sha256" text NOT NULL,
	"uploaded_by" text,
	"uploaded_by_name" text,
	"uploaded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"supersedes_id" uuid,
	"status" "evidence_status" DEFAULT 'active' NOT NULL,
	"metadata" jsonb,
	CONSTRAINT "evidence_file_storage_key_unique" UNIQUE("storage_key")
);
--> statement-breakpoint
CREATE TABLE "exception" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"exception_reference" text NOT NULL,
	"project_id" uuid NOT NULL,
	"exception_type" text NOT NULL,
	"severity" "exception_severity" NOT NULL,
	"affected_entity_type" text NOT NULL,
	"affected_entity_id" uuid,
	"affected_entity_label" text,
	"description" text NOT NULL,
	"detail" jsonb,
	"detected_at" timestamp with time zone DEFAULT now() NOT NULL,
	"assigned_to" text,
	"status" "exception_status" DEFAULT 'open' NOT NULL,
	"resolution_type" "resolution_type",
	"resolution_note" text,
	"resolved_at" timestamp with time zone,
	"resolved_by" text
);
--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organisation" ADD CONSTRAINT "organisation_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project" ADD CONSTRAINT "project_proponent_organisation_id_organisation_id_fk" FOREIGN KEY ("proponent_organisation_id") REFERENCES "public"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project" ADD CONSTRAINT "project_project_manager_id_user_id_fk" FOREIGN KEY ("project_manager_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project" ADD CONSTRAINT "project_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_config" ADD CONSTRAINT "project_config_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_config" ADD CONSTRAINT "project_config_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_member" ADD CONSTRAINT "project_member_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_member" ADD CONSTRAINT "project_member_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_member" ADD CONSTRAINT "project_member_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reporting_period" ADD CONSTRAINT "reporting_period_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reporting_period" ADD CONSTRAINT "reporting_period_locked_by_user_id_fk" FOREIGN KEY ("locked_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "technician" ADD CONSTRAINT "technician_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "technician" ADD CONSTRAINT "technician_organisation_id_organisation_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collection_point" ADD CONSTRAINT "collection_point_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collection_point" ADD CONSTRAINT "collection_point_organisation_id_organisation_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "collection_point" ADD CONSTRAINT "collection_point_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "container" ADD CONSTRAINT "container_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "container" ADD CONSTRAINT "container_owner_organisation_id_organisation_id_fk" FOREIGN KEY ("owner_organisation_id") REFERENCES "public"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "container" ADD CONSTRAINT "container_current_location_id_collection_point_id_fk" FOREIGN KEY ("current_location_id") REFERENCES "public"."collection_point"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "container" ADD CONSTRAINT "container_current_holder_org_id_organisation_id_fk" FOREIGN KEY ("current_holder_org_id") REFERENCES "public"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "container" ADD CONSTRAINT "container_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "destruction_facility" ADD CONSTRAINT "destruction_facility_organisation_id_organisation_id_fk" FOREIGN KEY ("organisation_id") REFERENCES "public"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "equipment" ADD CONSTRAINT "equipment_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "equipment" ADD CONSTRAINT "equipment_collection_point_id_collection_point_id_fk" FOREIGN KEY ("collection_point_id") REFERENCES "public"."collection_point"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "equipment" ADD CONSTRAINT "equipment_nameplate_refrigerant_id_refrigerant_id_fk" FOREIGN KEY ("nameplate_refrigerant_id") REFERENCES "public"."refrigerant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "equipment" ADD CONSTRAINT "equipment_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attestation" ADD CONSTRAINT "attestation_recovery_event_id_recovery_event_id_fk" FOREIGN KEY ("recovery_event_id") REFERENCES "public"."recovery_event"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attestation" ADD CONSTRAINT "attestation_signed_by_user_id_fk" FOREIGN KEY ("signed_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "container_weighing" ADD CONSTRAINT "container_weighing_container_id_container_id_fk" FOREIGN KEY ("container_id") REFERENCES "public"."container"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "container_weighing" ADD CONSTRAINT "container_weighing_event_id_material_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."material_event"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "container_weighing" ADD CONSTRAINT "container_weighing_measured_by_user_id_fk" FOREIGN KEY ("measured_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "material_event" ADD CONSTRAINT "material_event_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "material_event" ADD CONSTRAINT "material_event_reporting_period_id_reporting_period_id_fk" FOREIGN KEY ("reporting_period_id") REFERENCES "public"."reporting_period"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "material_event" ADD CONSTRAINT "material_event_location_id_collection_point_id_fk" FOREIGN KEY ("location_id") REFERENCES "public"."collection_point"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "material_event" ADD CONSTRAINT "material_event_performed_by_user_id_fk" FOREIGN KEY ("performed_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "material_event" ADD CONSTRAINT "material_event_voided_by_user_id_fk" FOREIGN KEY ("voided_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "material_event" ADD CONSTRAINT "material_event_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "material_movement" ADD CONSTRAINT "material_movement_event_id_material_event_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."material_event"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "material_movement" ADD CONSTRAINT "material_movement_source_container_id_container_id_fk" FOREIGN KEY ("source_container_id") REFERENCES "public"."container"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "material_movement" ADD CONSTRAINT "material_movement_destination_container_id_container_id_fk" FOREIGN KEY ("destination_container_id") REFERENCES "public"."container"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "material_movement" ADD CONSTRAINT "material_movement_refrigerant_id_refrigerant_id_fk" FOREIGN KEY ("refrigerant_id") REFERENCES "public"."refrigerant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "material_movement" ADD CONSTRAINT "material_movement_recovery_event_id_recovery_event_id_fk" FOREIGN KEY ("recovery_event_id") REFERENCES "public"."recovery_event"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recovery_event" ADD CONSTRAINT "recovery_event_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recovery_event" ADD CONSTRAINT "recovery_event_reporting_period_id_reporting_period_id_fk" FOREIGN KEY ("reporting_period_id") REFERENCES "public"."reporting_period"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recovery_event" ADD CONSTRAINT "recovery_event_equipment_id_equipment_id_fk" FOREIGN KEY ("equipment_id") REFERENCES "public"."equipment"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recovery_event" ADD CONSTRAINT "recovery_event_collection_point_id_collection_point_id_fk" FOREIGN KEY ("collection_point_id") REFERENCES "public"."collection_point"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recovery_event" ADD CONSTRAINT "recovery_event_technician_id_technician_id_fk" FOREIGN KEY ("technician_id") REFERENCES "public"."technician"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recovery_event" ADD CONSTRAINT "recovery_event_refrigerant_id_refrigerant_id_fk" FOREIGN KEY ("refrigerant_id") REFERENCES "public"."refrigerant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recovery_event" ADD CONSTRAINT "recovery_event_destination_container_id_container_id_fk" FOREIGN KEY ("destination_container_id") REFERENCES "public"."container"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recovery_event" ADD CONSTRAINT "recovery_event_submitted_by_user_id_fk" FOREIGN KEY ("submitted_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recovery_event" ADD CONSTRAINT "recovery_event_reviewed_by_user_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recovery_event" ADD CONSTRAINT "recovery_event_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "destruction_event" ADD CONSTRAINT "destruction_event_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "destruction_event" ADD CONSTRAINT "destruction_event_reporting_period_id_reporting_period_id_fk" FOREIGN KEY ("reporting_period_id") REFERENCES "public"."reporting_period"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "destruction_event" ADD CONSTRAINT "destruction_event_destruction_facility_id_destruction_facility_id_fk" FOREIGN KEY ("destruction_facility_id") REFERENCES "public"."destruction_facility"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "destruction_event" ADD CONSTRAINT "destruction_event_shipment_id_shipment_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipment"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "destruction_event" ADD CONSTRAINT "destruction_event_lab_analysis_id_lab_analysis_id_fk" FOREIGN KEY ("lab_analysis_id") REFERENCES "public"."lab_analysis"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "destruction_event" ADD CONSTRAINT "destruction_event_approved_by_user_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "destruction_event" ADD CONSTRAINT "destruction_event_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lab_analysis" ADD CONSTRAINT "lab_analysis_sample_id_sample_id_fk" FOREIGN KEY ("sample_id") REFERENCES "public"."sample"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lab_analysis" ADD CONSTRAINT "lab_analysis_laboratory_organisation_id_organisation_id_fk" FOREIGN KEY ("laboratory_organisation_id") REFERENCES "public"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lab_analysis" ADD CONSTRAINT "lab_analysis_accepted_by_user_id_fk" FOREIGN KEY ("accepted_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lab_analysis" ADD CONSTRAINT "lab_analysis_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lab_component" ADD CONSTRAINT "lab_component_lab_analysis_id_lab_analysis_id_fk" FOREIGN KEY ("lab_analysis_id") REFERENCES "public"."lab_analysis"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lab_component" ADD CONSTRAINT "lab_component_refrigerant_id_refrigerant_id_fk" FOREIGN KEY ("refrigerant_id") REFERENCES "public"."refrigerant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sample" ADD CONSTRAINT "sample_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sample" ADD CONSTRAINT "sample_source_container_id_container_id_fk" FOREIGN KEY ("source_container_id") REFERENCES "public"."container"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sample" ADD CONSTRAINT "sample_sampled_by_user_id_fk" FOREIGN KEY ("sampled_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sample" ADD CONSTRAINT "sample_laboratory_organisation_id_organisation_id_fk" FOREIGN KEY ("laboratory_organisation_id") REFERENCES "public"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sample" ADD CONSTRAINT "sample_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment" ADD CONSTRAINT "shipment_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment" ADD CONSTRAINT "shipment_origin_organisation_id_organisation_id_fk" FOREIGN KEY ("origin_organisation_id") REFERENCES "public"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment" ADD CONSTRAINT "shipment_destination_facility_id_destruction_facility_id_fk" FOREIGN KEY ("destination_facility_id") REFERENCES "public"."destruction_facility"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment" ADD CONSTRAINT "shipment_transporter_organisation_id_organisation_id_fk" FOREIGN KEY ("transporter_organisation_id") REFERENCES "public"."organisation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment" ADD CONSTRAINT "shipment_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment_line" ADD CONSTRAINT "shipment_line_shipment_id_shipment_id_fk" FOREIGN KEY ("shipment_id") REFERENCES "public"."shipment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shipment_line" ADD CONSTRAINT "shipment_line_container_id_container_id_fk" FOREIGN KEY ("container_id") REFERENCES "public"."container"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_event" ADD CONSTRAINT "audit_event_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_event" ADD CONSTRAINT "audit_event_actor_user_id_user_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evidence_file" ADD CONSTRAINT "evidence_file_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evidence_file" ADD CONSTRAINT "evidence_file_uploaded_by_user_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exception" ADD CONSTRAINT "exception_project_id_project_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."project"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exception" ADD CONSTRAINT "exception_assigned_to_user_id_fk" FOREIGN KEY ("assigned_to") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exception" ADD CONSTRAINT "exception_resolved_by_user_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "project_member_user_idx" ON "project_member" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "reporting_period_project_idx" ON "reporting_period" USING btree ("project_id","period_start");--> statement-breakpoint
CREATE INDEX "collection_point_project_idx" ON "collection_point" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "container_project_idx" ON "container" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "equipment_serial_idx" ON "equipment" USING btree ("project_id","serial_number");--> statement-breakpoint
CREATE INDEX "weighing_container_idx" ON "container_weighing" USING btree ("container_id");--> statement-breakpoint
CREATE INDEX "material_event_posted_idx" ON "material_event" USING btree ("status","voided_at");--> statement-breakpoint
CREATE INDEX "material_event_project_time_idx" ON "material_event" USING btree ("project_id","occurred_at");--> statement-breakpoint
CREATE INDEX "material_event_type_idx" ON "material_event" USING btree ("project_id","event_type");--> statement-breakpoint
CREATE INDEX "movement_source_idx" ON "material_movement" USING btree ("source_container_id");--> statement-breakpoint
CREATE INDEX "movement_destination_idx" ON "material_movement" USING btree ("destination_container_id");--> statement-breakpoint
CREATE INDEX "movement_event_idx" ON "material_movement" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "recovery_project_status_idx" ON "recovery_event" USING btree ("project_id","status");--> statement-breakpoint
CREATE INDEX "recovery_container_idx" ON "recovery_event" USING btree ("destination_container_id");--> statement-breakpoint
CREATE INDEX "recovery_completed_idx" ON "recovery_event" USING btree ("recovery_completed_at");--> statement-breakpoint
CREATE INDEX "lab_analysis_sample_idx" ON "lab_analysis" USING btree ("sample_id");--> statement-breakpoint
CREATE INDEX "lab_component_analysis_idx" ON "lab_component" USING btree ("lab_analysis_id");--> statement-breakpoint
CREATE INDEX "sample_container_idx" ON "sample" USING btree ("source_container_id");--> statement-breakpoint
CREATE INDEX "shipment_facility_idx" ON "shipment" USING btree ("destination_facility_id");--> statement-breakpoint
CREATE INDEX "shipment_line_container_idx" ON "shipment_line" USING btree ("container_id");--> statement-breakpoint
CREATE INDEX "audit_project_time_idx" ON "audit_event" USING btree ("project_id","occurred_at");--> statement-breakpoint
CREATE INDEX "audit_entity_idx" ON "audit_event" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "audit_actor_idx" ON "audit_event" USING btree ("actor_user_id");--> statement-breakpoint
CREATE INDEX "audit_action_idx" ON "audit_event" USING btree ("action");--> statement-breakpoint
CREATE INDEX "evidence_entity_idx" ON "evidence_file" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "evidence_project_idx" ON "evidence_file" USING btree ("project_id","document_type");--> statement-breakpoint
CREATE INDEX "exception_project_status_idx" ON "exception" USING btree ("project_id","status","severity");--> statement-breakpoint
CREATE INDEX "exception_entity_idx" ON "exception" USING btree ("affected_entity_type","affected_entity_id");