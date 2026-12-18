BEGIN;

ALTER TABLE "audit_events" ADD COLUMN "details" JSONB;

CREATE TYPE "AppRole" AS ENUM ('EMPLOYEE', 'HR', 'IT_HEAD', 'STORE_ADMIN', 'DEPARTMENT_HEAD', 'PROCUREMENT', 'EXECUTIVE', 'SUPER_ADMIN');
CREATE TYPE "EmploymentStatus" AS ENUM ('ACTIVE', 'LEAVING', 'LEFT');

CREATE TABLE "accounts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "employee_ref" VARCHAR(64),
    "display_name" VARCHAR(120) NOT NULL,
    "tenant_id" UUID,
    "object_id" UUID,
    "emergency_login" VARCHAR(64),
    "password_hash" VARCHAR(192),
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "employment_status" "EmploymentStatus" NOT NULL DEFAULT 'ACTIVE',
    "roles" "AppRole"[] NOT NULL DEFAULT ARRAY['EMPLOYEE']::"AppRole"[],
    CONSTRAINT "accounts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "accounts_identity_kind" CHECK (
      ("employee_ref" IS NOT NULL AND "tenant_id" IS NOT NULL AND "object_id" IS NOT NULL
        AND "emergency_login" IS NULL AND "password_hash" IS NULL)
      OR ("employee_ref" IS NULL AND "tenant_id" IS NULL AND "object_id" IS NULL
        AND "emergency_login" IS NOT NULL AND "password_hash" IS NOT NULL
        AND "roles" = ARRAY['SUPER_ADMIN']::"AppRole"[])
    ),
    CONSTRAINT "accounts_nonempty_roles" CHECK (cardinality("roles") > 0)
);

CREATE UNIQUE INDEX "accounts_employee_ref_key" ON "accounts" ("employee_ref");
CREATE UNIQUE INDEX "accounts_tenant_id_object_id_key" ON "accounts" ("tenant_id", "object_id");
CREATE UNIQUE INDEX "accounts_emergency_login_key" ON "accounts" ("emergency_login");

CREATE TABLE "app_sessions" (
    "token_hash" CHAR(64) NOT NULL,
    "account_id" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "app_sessions_pkey" PRIMARY KEY ("token_hash"),
    CONSTRAINT "app_sessions_account_id_fkey" FOREIGN KEY ("account_id")
      REFERENCES "accounts" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "app_sessions_account_id_idx" ON "app_sessions" ("account_id");
CREATE INDEX "app_sessions_expires_at_idx" ON "app_sessions" ("expires_at");

CREATE TABLE "oidc_flows" (
    "token_hash" CHAR(64) NOT NULL,
    "state" CHAR(43) NOT NULL,
    "nonce" CHAR(43) NOT NULL,
    "verifier" CHAR(43) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "oidc_flows_pkey" PRIMARY KEY ("token_hash")
);

CREATE INDEX "oidc_flows_expires_at_idx" ON "oidc_flows" ("expires_at");

COMMIT;
