"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { AttemptFeedback } from "@/lib/types";
import { Icon } from "./icon";
import { Card } from "./ui";

export const FALLBACK_LABEL = "Nhận xét tự động từ thống kê";

// Tải riêng sau trang kết quả vì backend có thể phải chờ AI tới 15 giây.
// Lỗi thì ẩn thẻ: nhận xét là phần phụ, không chặn học viên xem kết quả.
export function AttemptFeedbackCard({ attemptId }: { attemptId: string }) {
  const [feedback, setFeedback] = useState<AttemptFeedback | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    api<AttemptFeedback>(`/attempts/${attemptId}/feedback`)
      .then((data) => active && setFeedback(data))
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [attemptId]);

  if (failed) return null;
  return (
    <Card className="mb-4">
      <h2 className="mb-2 flex items-center gap-2 text-headline-sm font-semibold text-primary">
        <Icon name="auto_awesome" /> Nhận xét của AI
      </h2>
      {feedback ? (
        <>
          <p className="whitespace-pre-line">{feedback.content}</p>
          {feedback.source === "FALLBACK" && (
            <p className="mt-2 text-body-subtle text-on-surface-variant">{FALLBACK_LABEL}</p>
          )}
        </>
      ) : (
        <p className="text-on-surface-variant">Đang tạo nhận xét...</p>
      )}
    </Card>
  );
}
