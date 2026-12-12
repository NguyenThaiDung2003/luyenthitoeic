"use client";

import { useState } from "react";
import { api, ApiError } from "@/lib/api";
import { EXPLANATION_SECTIONS, type StudentExplanation } from "@/lib/types";
import { Icon } from "./icon";
import { secondaryButtonClass } from "./ui";

export const NO_AI_MESSAGE = "Chưa có giải thích AI cho lựa chọn này";

// Lời giải thích AI được sinh sẵn và giáo viên duyệt trước; nút chỉ đọc bản đã duyệt, không gọi AI
export function AiExplanation({ attemptId, questionId }: { attemptId: string; questionId: string }) {
  const [data, setData] = useState<StudentExplanation | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await api<StudentExplanation>(`/attempts/${attemptId}/questions/${questionId}/explanation`));
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Không tải được giải thích.");
    } finally {
      setLoading(false);
    }
  };

  const vote = async (helpful: boolean) => {
    const explanation = data?.explanation;
    if (!explanation) return;
    setError(null);
    try {
      await api(`/ai-explanations/${explanation.id}/feedback`, { method: "POST", body: { helpful } });
      setData({ ...data, explanation: { ...explanation, helpful } });
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Không gửi được phản hồi.");
    }
  };

  if (!data) {
    return (
      <div className="mt-2">
        <button type="button" disabled={loading} onClick={() => void load()} className={secondaryButtonClass}>
          <Icon name="auto_awesome" />
          {loading ? "Đang tải..." : error ? "Thử lại" : "Giải thích bằng AI"}
        </button>
        {error && <p role="alert" className="mt-2 text-body-subtle text-error">{error}</p>}
      </div>
    );
  }

  const { explanation, prepared } = data;
  return (
    <section aria-label="Giải thích bằng AI" className="mt-2 rounded-lg bg-primary-fixed/50 p-3">
      <h3 className="mb-2 flex items-center gap-2 font-semibold text-primary">
        <Icon name="auto_awesome" /> Giải thích bằng AI
      </h3>
      {explanation ? (
        <>
          <dl className="flex flex-col gap-2 text-body-subtle">
            {EXPLANATION_SECTIONS.map(([key, label]) => (
              <div key={key}>
                <dt className="font-semibold">{label}</dt>
                <dd>{explanation.content[key]}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-label-sm text-on-surface-variant">
            Nội dung do AI tạo và đã được giáo viên duyệt.
          </p>
          <div className="mt-2 flex items-center gap-2">
            <span className="text-body-subtle">Lời giải thích này có hữu ích không?</span>
            {([[true, "thumb_up", "Hữu ích"], [false, "thumb_down", "Chưa hữu ích"]] as const).map(([value, icon, label]) => (
              <button
                key={label}
                type="button"
                aria-label={label}
                aria-pressed={explanation.helpful === value}
                onClick={() => void vote(value)}
                className={`rounded-lg p-1.5 ${explanation.helpful === value ? "bg-primary text-on-primary" : "bg-surface-container text-primary"}`}
              >
                <Icon name={icon} />
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          {prepared && (
            <p className="flex gap-2 text-body-subtle">
              <Icon name="lightbulb" className="text-secondary" />
              <span>{prepared}</span>
            </p>
          )}
          <p className="mt-2 text-body-subtle text-on-surface-variant">{NO_AI_MESSAGE}</p>
        </>
      )}
      {error && <p role="alert" className="mt-2 text-body-subtle text-error">{error}</p>}
    </section>
  );
}
