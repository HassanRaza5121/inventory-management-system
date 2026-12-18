BEGIN;

-- CreateEnum
CREATE TYPE "OrgUnitKind" AS ENUM ('DEPARTMENT', 'TEAM');

-- CreateEnum
CREATE TYPE "LocationKind" AS ENUM ('BUILDING', 'FLOOR', 'ROOM', 'AREA', 'BIN');

-- CreateEnum
CREATE TYPE "ItemKind" AS ENUM ('ASSET', 'CONSUMABLE', 'LICENSE');

-- CreateTable
CREATE TABLE "org_units" (
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "kind" "OrgUnitKind" NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "parent_code" VARCHAR(32),

    CONSTRAINT "org_units_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "employees" (
    "employee_ref" VARCHAR(64) NOT NULL,
    "display_name" VARCHAR(120) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "org_unit_code" VARCHAR(32),
    "manager_ref" VARCHAR(64),

    CONSTRAINT "employees_pkey" PRIMARY KEY ("employee_ref")
);

-- CreateTable
CREATE TABLE "locations" (
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "kind" "LocationKind" NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "parent_code" VARCHAR(32),

    CONSTRAINT "locations_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "vendors" (
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "country_code" CHAR(2),
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "vendors_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "item_groups" (
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "item_groups_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "item_categories" (
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "kind" "ItemKind" NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "group_code" VARCHAR(32) NOT NULL,

    CONSTRAINT "item_categories_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "item_definitions" (
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "base_unit" VARCHAR(24) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "category_code" VARCHAR(32) NOT NULL,

    CONSTRAINT "item_definitions_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "directory_revision" (
    "id" INTEGER NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "directory_revision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employee_imports" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "token_hash" CHAR(64) NOT NULL,
    "actor_id" UUID NOT NULL,
    "file_hash" CHAR(64) NOT NULL,
    "revision" INTEGER NOT NULL,
    "row_count" INTEGER NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "committed_at" TIMESTAMPTZ(3),
    "created_count" INTEGER,
    "updated_count" INTEGER,

    CONSTRAINT "employee_imports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "org_units_parent_code_idx" ON "org_units"("parent_code");

-- CreateIndex
CREATE INDEX "employees_org_unit_code_idx" ON "employees"("org_unit_code");

-- CreateIndex
CREATE INDEX "employees_manager_ref_idx" ON "employees"("manager_ref");

-- CreateIndex
CREATE INDEX "locations_parent_code_idx" ON "locations"("parent_code");

-- CreateIndex
CREATE INDEX "item_categories_group_code_idx" ON "item_categories"("group_code");

-- CreateIndex
CREATE INDEX "item_definitions_category_code_idx" ON "item_definitions"("category_code");

-- CreateIndex
CREATE UNIQUE INDEX "employee_imports_token_hash_key" ON "employee_imports"("token_hash");

-- CreateIndex
CREATE INDEX "employee_imports_committed_at_expires_at_idx" ON "employee_imports"("committed_at", "expires_at");

-- Link existing Phase 3 accounts without changing their identity, roles or sessions.
INSERT INTO "employees" ("employee_ref", "display_name")
SELECT "employee_ref", "display_name" FROM "accounts" WHERE "employee_ref" IS NOT NULL;

INSERT INTO "directory_revision" ("id", "version") VALUES (1, 0);

ALTER TABLE "org_units" ADD CONSTRAINT "org_units_parent_required"
CHECK (("kind" = 'DEPARTMENT') = ("parent_code" IS NULL) AND "parent_code" IS DISTINCT FROM "code");
ALTER TABLE "locations" ADD CONSTRAINT "locations_parent_required"
CHECK (("kind" = 'BUILDING') = ("parent_code" IS NULL) AND "parent_code" IS DISTINCT FROM "code");
ALTER TABLE "employees" ADD CONSTRAINT "employees_no_self_manager"
CHECK ("manager_ref" IS DISTINCT FROM "employee_ref");

-- AddForeignKey
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_employee_ref_fkey" FOREIGN KEY ("employee_ref") REFERENCES "employees"("employee_ref") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "org_units" ADD CONSTRAINT "org_units_parent_code_fkey" FOREIGN KEY ("parent_code") REFERENCES "org_units"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employees" ADD CONSTRAINT "employees_org_unit_code_fkey" FOREIGN KEY ("org_unit_code") REFERENCES "org_units"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employees" ADD CONSTRAINT "employees_manager_ref_fkey" FOREIGN KEY ("manager_ref") REFERENCES "employees"("employee_ref") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "locations" ADD CONSTRAINT "locations_parent_code_fkey" FOREIGN KEY ("parent_code") REFERENCES "locations"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_categories" ADD CONSTRAINT "item_categories_group_code_fkey" FOREIGN KEY ("group_code") REFERENCES "item_groups"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_definitions" ADD CONSTRAINT "item_definitions_category_code_fkey" FOREIGN KEY ("category_code") REFERENCES "item_categories"("code") ON DELETE RESTRICT ON UPDATE CASCADE;


COMMIT;
