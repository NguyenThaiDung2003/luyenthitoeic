import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AttemptFeedbackCard, FALLBACK_LABEL } from "./attempt-feedback";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("AttemptFeedbackCard", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("hiện nhận xét của AI, không kèm nhãn dự phòng", async () => {
    const fetchMock = vi.fn(async () => json({ content: "Bạn làm tốt Từ loại.", source: "AI" }));
    vi.stubGlobal("fetch", fetchMock);
    render(<AttemptFeedbackCard attemptId="a1" />);

    expect(screen.getByText("Đang tạo nhận xét...")).toBeDefined();
    expect(await screen.findByText("Bạn làm tốt Từ loại.")).toBeDefined();
    expect(screen.queryByText(FALLBACK_LABEL)).toBeNull();
    const [url] = fetchMock.mock.calls[0] as unknown as [string];
    expect(url).toBe("/api/attempts/a1/feedback");
  });

  it("bản dựng từ thống kê có nhãn riêng", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ content: "Bạn đạt 250/495.", source: "FALLBACK" })));
    render(<AttemptFeedbackCard attemptId="a1" />);

    expect(await screen.findByText("Bạn đạt 250/495.")).toBeDefined();
    expect(screen.getByText(FALLBACK_LABEL)).toBeDefined();
  });

  it("lỗi thì ẩn thẻ, không chặn trang kết quả", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ message: "Lỗi" }, 500)));
    const { container } = render(<AttemptFeedbackCard attemptId="a1" />);

    await vi.waitFor(() => expect(container.textContent).toBe(""));
  });
});
