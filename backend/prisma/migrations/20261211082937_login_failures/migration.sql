-- CreateTable
CREATE TABLE "login_failures" (
    "email" TEXT NOT NULL,
    "fail_count" INTEGER NOT NULL,
    "window_start" TIMESTAMPTZ NOT NULL,
    "locked_until" TIMESTAMPTZ,

    CONSTRAINT "login_failures_pkey" PRIMARY KEY ("email")
);
