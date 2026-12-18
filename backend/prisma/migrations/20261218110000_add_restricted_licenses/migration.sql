BEGIN;

-- CreateEnum
CREATE TYPE "LicenseKind" AS ENUM ('PER_SEAT', 'PER_TEAM', 'SHARED_ACCOUNT');

-- CreateEnum
CREATE TYPE "LicenseCycle" AS ENUM ('MONTHLY', 'YEARLY', 'CUSTOM');

-- CreateTable
CREATE TABLE "software_licenses" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "item_code" VARCHAR(32) NOT NULL,
    "vendor_code" VARCHAR(32) NOT NULL,
    "owner_id" UUID NOT NULL,
    "reference" VARCHAR(100) NOT NULL,
    "kind" "LicenseKind" NOT NULL,
    "quantity" INTEGER NOT NULL,
    "cycle" "LicenseCycle" NOT NULL,
    "cost" DECIMAL(18,2) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "renews_on" DATE NOT NULL,

    CONSTRAINT "software_licenses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "license_grants" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "license_id" UUID NOT NULL,
    "employee_ref" VARCHAR(64),
    "team_code" VARCHAR(32),
    "granted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "granted_by" UUID NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),
    "revoked_by" UUID,
    "revoke_reason" VARCHAR(300),

    CONSTRAINT "license_grants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "license_exit_tasks" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "case_id" UUID NOT NULL,
    "grant_id" UUID NOT NULL,
    "cleared_at" TIMESTAMPTZ(3),
    "cleared_by" UUID,

    CONSTRAINT "license_exit_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "software_licenses_renews_on_id_idx" ON "software_licenses"("renews_on", "id");

-- CreateIndex
CREATE UNIQUE INDEX "software_licenses_vendor_code_reference_key" ON "software_licenses"("vendor_code", "reference");

-- CreateIndex
CREATE INDEX "license_grants_license_id_id_idx" ON "license_grants"("license_id", "id");

-- CreateIndex
CREATE INDEX "license_grants_employee_ref_idx" ON "license_grants"("employee_ref");

-- CreateIndex
CREATE INDEX "license_grants_team_code_idx" ON "license_grants"("team_code");

-- CreateIndex
CREATE INDEX "license_exit_tasks_grant_id_idx" ON "license_exit_tasks"("grant_id");

-- CreateIndex
CREATE UNIQUE INDEX "license_exit_tasks_case_id_grant_id_key" ON "license_exit_tasks"("case_id", "grant_id");

-- AddForeignKey
ALTER TABLE "software_licenses" ADD CONSTRAINT "software_licenses_item_code_fkey" FOREIGN KEY ("item_code") REFERENCES "item_definitions"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "software_licenses" ADD CONSTRAINT "software_licenses_vendor_code_fkey" FOREIGN KEY ("vendor_code") REFERENCES "vendors"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "software_licenses" ADD CONSTRAINT "software_licenses_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "license_grants" ADD CONSTRAINT "license_grants_license_id_fkey" FOREIGN KEY ("license_id") REFERENCES "software_licenses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "license_grants" ADD CONSTRAINT "license_grants_employee_ref_fkey" FOREIGN KEY ("employee_ref") REFERENCES "employees"("employee_ref") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "license_grants" ADD CONSTRAINT "license_grants_team_code_fkey" FOREIGN KEY ("team_code") REFERENCES "org_units"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "license_exit_tasks" ADD CONSTRAINT "license_exit_tasks_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "clearance_cases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "license_exit_tasks" ADD CONSTRAINT "license_exit_tasks_grant_id_fkey" FOREIGN KEY ("grant_id") REFERENCES "license_grants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE software_licenses ADD CONSTRAINT software_license_capacity
CHECK (quantity BETWEEN 1 AND 100000 AND cost >= 0 AND currency IN ('PKR','USD','EUR','GBP','AED','SAR'));

ALTER TABLE license_grants ADD CONSTRAINT license_grant_complete
CHECK (num_nonnulls(employee_ref, team_code) = 1
  AND num_nonnulls(revoked_at, revoked_by, revoke_reason) IN (0,3)
  AND (revoked_at IS NULL OR revoked_at >= granted_at));

ALTER TABLE license_exit_tasks ADD CONSTRAINT license_exit_complete
CHECK ((cleared_at IS NULL) = (cleared_by IS NULL));

CREATE UNIQUE INDEX license_grant_active_employee ON license_grants(license_id, employee_ref)
WHERE revoked_at IS NULL AND employee_ref IS NOT NULL;
CREATE UNIQUE INDEX license_grant_active_team ON license_grants(license_id, team_code)
WHERE revoked_at IS NULL AND team_code IS NOT NULL;

CREATE FUNCTION enforce_license_grant() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE capacity integer; license_kind "LicenseKind";
BEGIN
  SELECT quantity, kind INTO capacity, license_kind FROM software_licenses WHERE id = NEW.license_id FOR UPDATE;
  IF (license_kind = 'PER_TEAM') <> (NEW.team_code IS NOT NULL) THEN
    RAISE EXCEPTION 'Grant holder does not match entitlement' USING ERRCODE = '23514';
  END IF;
  IF (SELECT count(*) FROM license_grants WHERE license_id = NEW.license_id AND revoked_at IS NULL) >= capacity THEN
    RAISE EXCEPTION 'License capacity exceeded' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER license_grant_capacity BEFORE INSERT ON license_grants
FOR EACH ROW EXECUTE FUNCTION enforce_license_grant();

CREATE FUNCTION enforce_license_renewal() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.kind <> OLD.kind OR
    (SELECT count(*) FROM license_grants WHERE license_id = NEW.id AND revoked_at IS NULL) > NEW.quantity THEN
    RAISE EXCEPTION 'Renewal conflicts with active grants' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER license_renewal_capacity BEFORE UPDATE OF quantity, kind ON software_licenses
FOR EACH ROW EXECUTE FUNCTION enforce_license_renewal();


CREATE FUNCTION protect_license_grant_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.license_id, NEW.employee_ref, NEW.team_code, NEW.granted_at, NEW.granted_by)
    IS DISTINCT FROM (OLD.license_id, OLD.employee_ref, OLD.team_code, OLD.granted_at, OLD.granted_by)
    OR (OLD.revoked_at IS NOT NULL AND NEW IS DISTINCT FROM OLD) THEN
    RAISE EXCEPTION 'License grant history is immutable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER license_grant_history BEFORE UPDATE ON license_grants
FOR EACH ROW EXECUTE FUNCTION protect_license_grant_history();

COMMIT;
