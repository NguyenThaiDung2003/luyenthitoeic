-- CreateTable
CREATE TABLE "attempt_feedback" (
    "attempt_id" UUID NOT NULL,
    "content" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "prompt_version" TEXT NOT NULL,
    "input_tokens" INTEGER NOT NULL,
    "output_tokens" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attempt_feedback_pkey" PRIMARY KEY ("attempt_id")
);

-- AddForeignKey
ALTER TABLE "attempt_feedback" ADD CONSTRAINT "attempt_feedback_attempt_id_fkey" FOREIGN KEY ("attempt_id") REFERENCES "attempts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
