"use client";

import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import {
  EXPLANATION_SECTIONS,
  EXPLANATION_STATUS_LABELS,
  type ExplanationContent,
  type ExplanationStatus,
  OPTION_KEYS,
  type Page,
  PART_LABELS,
  type ReviewExplanation,
  type Topic,
} from "@/lib/types";
import { Icon } from "./icon";
import { Card, EmptyState, ErrorBanner, fieldClass, PageHeader, primaryButtonClass, secondaryButtonClass } from "./ui";

const PAGE_SIZE = 10;

const STATUS_STYLES: Record<ExplanationStatus, string> = {
  PENDING: "bg-secondary-fixed text-on-secondary-container",
  APPROVED: "bg-tertiary-fixed text-on-tertiary-fixed-variant",
  REJECTED: "bg-error-container text-on-error-container",
};

// Trang giáo viên duyệt lời giải thích AI sinh sẵn; học viên chỉ thấy bản đã duyệt
export function ExplanationReview() {
  const [topics, setTopics] = useState<Topic[]>([]);
  const [result, setResult] = useState<Page<ReviewExplanation> | null>(null);
  const [filters, setFilters] = useState<{ status: ExplanationStatus | ""; topicId: string }>({
    status: "PENDING",
    topicId: "",
  });
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) });
    if (filters.status) params.set("status", filters.status);
    if (filters.topicId) params.set("topicId", filters.topicId);
    try {
      const [explanations, topicList] = await Promise.all([
        api<Page<ReviewExplanation>>(`/teacher/ai-explanations?${params}`),
        api<Topic[]>("/topics"),
      ]);
      setResult(explanations);
      setTopics(topicList);
      setError(null);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Không tải được dữ liệu.");
    }
  }, [filters, page]);

  // Gọi qua hẹn giờ như trang ngân hàng câu hỏi để không đặt state ngay trong effect
  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  const setFilter = (key: keyof typeof filters, value: string) => {
    setPage(1);
    setFilters((current) => ({ ...current, [key]: value }));
  };

  const act = async (path: string, init: { method: string; body?: unknown }) => {
    try {
      await api(`/teacher/ai-explanations/${path}`, init);
      await load();
      return true;
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Không lưu được thay đổi.");
      return false;
    }
  };

  const totalPages = result ? Math.max(1, Math.ceil(result.total / PAGE_SIZE)) : 1;

  return (
    <>
      <PageHeader
        title="Duyệt giải thích AI"
        description={result ? `${result.total} lời giải thích` : undefined}
      />
      {error && <ErrorBanner message={error} />}

      <Card className="mb-4">
        <div className="grid gap-3 md:grid-cols-2">
          <select
            aria-label="Lọc theo trạng thái"
            value={filters.status}
            onChange={(event) => setFilter("status", event.target.value)}
            className={fieldClass}
          >
            <option value="">Mọi trạng thái</option>
            {Object.entries(EXPLANATION_STATUS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
          <select
            aria-label="Lọc theo chủ đề"
            value={filters.topicId}
            onChange={(event) => setFilter("topicId", event.target.value)}
            className={fieldClass}
          >
            <option value="">Tất cả chủ đề</option>
            {topics.map((topic) => (
              <option key={topic.id} value={topic.id}>{topic.name}</option>
            ))}
          </select>
        </div>
      </Card>

      {result?.items.length === 0 ? (
        <Card>
          <EmptyState icon="auto_awesome" title="Không có lời giải thích phù hợp" />
        </Card>
      ) : (
        <ul className="flex flex-col gap-4">
          {result?.items.map((item) => (
            <ReviewCard
              key={item.id}
              item={item}
              onApprove={() => act(`${item.id}/approve`, { method: "POST" })}
              onReject={() => act(`${item.id}/reject`, { method: "POST" })}
              onSave={(content) => act(item.id, { method: "PATCH", body: { content } })}
            />
          ))}
        </ul>
      )}

      {totalPages > 1 && (
        <div className="mt-4 flex items-center justify-center gap-3">
          <button type="button" disabled={page === 1} onClick={() => setPage(page - 1)} className={secondaryButtonClass}>Trước</button>
          <span>Trang {page} / {totalPages}</span>
          <button type="button" disabled={page === totalPages} onClick={() => setPage(page + 1)} className={secondaryButtonClass}>Sau</button>
        </div>
      )}
    </>
  );
}

function ReviewCard({
  item,
  onApprove,
  onReject,
  onSave,
}: {
  item: ReviewExplanation;
  onApprove: () => Promise<boolean>;
  onReject: () => Promise<boolean>;
  onSave: (content: ExplanationContent) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<ExplanationContent | null>(null);
  const { question } = item;

  return (
    <li>
      <Card>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-body-subtle text-on-surface-variant">
            {PART_LABELS[question.part]} · {question.topic.name}
          </p>
          <span className={`rounded-full px-2.5 py-0.5 text-label-sm font-semibold ${STATUS_STYLES[item.status]}`}>
            {EXPLANATION_STATUS_LABELS[item.status]}
          </span>
        </div>
        {question.passage && (
          <details className="mb-2">
            <summary className="cursor-pointer text-body-subtle font-semibold text-primary">
              Đoạn văn: {question.passage.title}
            </summary>
            <p className="mt-1 whitespace-pre-line text-body-subtle">{question.passage.content}</p>
          </details>
        )}
        <p className="font-semibold">{question.content}</p>
        <ul className="mt-2 flex flex-col gap-1">
          {question.options.map((option, index) => {
            const key = OPTION_KEYS[index];
            const isAnswer = key === question.correctOption;
            const isSelected = key === item.selectedOption;
            return (
              <li
                key={key}
                className={`rounded-lg px-2 py-1 ${isAnswer ? "bg-tertiary-fixed/50 font-semibold" : isSelected ? "bg-error-container" : ""}`}
              >
                {key}. {option}
                {isAnswer && <span className="ml-2 text-label-sm font-semibold">(đáp án đúng)</span>}
                {isSelected && <span className="ml-2 text-label-sm font-semibold">(lựa chọn sai được giải thích)</span>}
              </li>
            );
          })}
        </ul>
        {question.explanation && (
          <p className="mt-2 flex gap-2 rounded-lg bg-surface-container p-2 text-body-subtle">
            <Icon name="lightbulb" className="text-secondary" />
            <span>Giải thích soạn sẵn: {question.explanation}</span>
          </p>
        )}

        <div className="mt-3 rounded-lg bg-primary-fixed/50 p-3">
          {draft ? (
            <form
              aria-label="Sửa lời giải thích"
              className="flex flex-col gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void onSave(draft).then((saved) => saved && setDraft(null));
              }}
            >
              {EXPLANATION_SECTIONS.map(([key, label]) => (
                <label key={key} className="flex flex-col gap-1 text-body-subtle font-semibold">
                  {label}
                  <textarea
                    value={draft[key]}
                    rows={2}
                    onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
                    className={`${fieldClass} font-normal`}
                  />
                </label>
              ))}
              <div className="flex gap-2">
                <button type="submit" className={primaryButtonClass}>Lưu</button>
                <button type="button" onClick={() => setDraft(null)} className={secondaryButtonClass}>Hủy</button>
              </div>
            </form>
          ) : (
            <dl className="flex flex-col gap-2 text-body-subtle">
              {EXPLANATION_SECTIONS.map(([key, label]) => (
                <div key={key}>
                  <dt className="font-semibold">{label}</dt>
                  <dd>{item.content[key]}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>

        <p className="mt-2 text-label-sm text-on-surface-variant">
          {item.model} · {item.promptVersion}
          {item.inputTokens !== null && ` · ${item.inputTokens} token vào, ${item.outputTokens ?? 0} token ra`}
          {` · ${item.helpfulCount} hữu ích, ${item.notHelpfulCount} chưa hữu ích`}
          {item.reviewedBy && ` · Duyệt bởi ${item.reviewedBy.fullName}`}
        </p>

        {!draft && (
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => setDraft({ ...item.content })} className={secondaryButtonClass}>
              <Icon name="edit" /> Sửa
            </button>
            {item.status !== "APPROVED" && (
              <button type="button" onClick={() => void onApprove()} className={primaryButtonClass}>
                <Icon name="check" /> Duyệt
              </button>
            )}
            {item.status !== "REJECTED" && (
              <button type="button" onClick={() => void onReject()} className={`${secondaryButtonClass} text-error`}>
                <Icon name="close" /> Loại
              </button>
            )}
          </div>
        )}
      </Card>
    </li>
  );
}
