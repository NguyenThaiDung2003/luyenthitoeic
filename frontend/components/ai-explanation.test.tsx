import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AiExplanation, NO_AI_MESSAGE } from "./ai-explanation";

const approved = {
  explanation: {
    id: "e1",
    helpful: null,
    content: { whyCorrect: "Lý do đúng", whyWrong: "Lý do sai", keyPoint: "Ghi nhớ", similarExample: "Ví dụ" },
  },
  prepared: "Giải thích soạn sẵn",
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("AiExplanation", () => {
  afterEach(() => vi.unstubAllGlobals());

  const open = async () => {
    render(<AiExplanation attemptId="a1" questionId="q1" />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /Giải thích bằng AI/ }));
    return user;
  };

  it("chỉ gọi API (GET) khi học viên bấm, rồi hiện đủ bốn phần của bản đã duyệt", async () => {
    const fetchMock = vi.fn(async () => json(approved));
    vi.stubGlobal("fetch", fetchMock);
    render(<AiExplanation attemptId="a1" questionId="q1" />);
    expect(fetchMock).not.toHaveBeenCalled();

    await userEvent.setup().click(screen.getByRole("button", { name: /Giải thích bằng AI/ }));

    for (const text of Object.values(approved.explanation.content)) {
      expect(await screen.findByText(text)).toBeDefined();
    }
    expect(screen.queryByText(NO_AI_MESSAGE)).toBeNull();
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/attempts/a1/questions/q1/explanation");
    expect(init.method).toBe("GET");
  });

  it("chưa có bản duyệt thì hiện giải thích soạn sẵn kèm thông báo", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ explanation: null, prepared: "Giải thích soạn sẵn" })));

    await open();

    expect(await screen.findByText("Giải thích soạn sẵn")).toBeDefined();
    expect(screen.getByText(NO_AI_MESSAGE)).toBeDefined();
    expect(screen.queryByRole("button", { name: "Hữu ích" })).toBeNull();
  });

  it("chưa có bản duyệt và không có giải thích soạn sẵn thì chỉ hiện thông báo", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ explanation: null, prepared: null })));

    await open();

    expect(await screen.findByText(NO_AI_MESSAGE)).toBeDefined();
  });

  it("báo lỗi và cho thử lại", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json({ message: "Bài chưa nộp nên chưa xem được giải thích" }, 409))
      .mockResolvedValueOnce(json(approved));
    vi.stubGlobal("fetch", fetchMock);

    const user = await open();

    expect((await screen.findByRole("alert")).textContent).toContain("Bài chưa nộp");
    await user.click(screen.getByRole("button", { name: /Thử lại/ }));
    expect(await screen.findByText("Lý do đúng")).toBeDefined();
  });

  it("gửi phản hồi và đánh dấu lựa chọn", async () => {
    const fetchMock = vi.fn(async (url: string) =>
      url.endsWith("/feedback") ? json({ helpful: false }) : json(approved),
    );
    vi.stubGlobal("fetch", fetchMock);

    const user = await open();
    const button = await screen.findByRole("button", { name: "Chưa hữu ích" });
    await user.click(button);

    await vi.waitFor(() => expect(button.getAttribute("aria-pressed")).toBe("true"));
    expect(fetchMock).toHaveBeenLastCalledWith(
      "/api/ai-explanations/e1/feedback",
      expect.objectContaining({ body: JSON.stringify({ helpful: false }) }),
    );
  });
});
