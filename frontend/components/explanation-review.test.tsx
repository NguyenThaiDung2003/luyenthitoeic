import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ExplanationReview } from "./explanation-review";

const item = {
  id: "e1",
  selectedOption: "B",
  content: { whyCorrect: "Lý do đúng", whyWrong: "Lý do sai", keyPoint: "Ghi nhớ", similarExample: "Ví dụ" },
  status: "PENDING",
  model: "gemini-test",
  promptVersion: "explain-answer",
  inputTokens: 100,
  outputTokens: 50,
  helpfulCount: 0,
  notHelpfulCount: 0,
  reviewedAt: null,
  reviewedBy: null,
  question: {
    id: "q1",
    part: "PART_5",
    content: "The meeting starts _____ 9 a.m.",
    options: ["at", "in", "on", "by"],
    correctOption: "A",
    explanation: "Dùng at trước giờ.",
    topic: { id: "t1", name: "Giới từ" },
    passage: null,
  },
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function mockApi() {
  const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async (url) => {
    if (url === "/api/topics") return json([{ id: "t1", name: "Giới từ" }]);
    if (url.startsWith("/api/teacher/ai-explanations?")) return json({ items: [item], total: 1, page: 1, pageSize: 10 });
    return json(item);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const listCalls = (fetchMock: ReturnType<typeof mockApi>) =>
  fetchMock.mock.calls.map(([url]) => url).filter((url) => url.startsWith("/api/teacher/ai-explanations?"));

describe("ExplanationReview", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("mặc định lọc bản chờ duyệt và hiện câu hỏi, lựa chọn sai, nội dung", async () => {
    const fetchMock = mockApi();
    render(<ExplanationReview />);

    expect(await screen.findByText("Lý do đúng")).toBeDefined();
    expect(screen.getByText("The meeting starts _____ 9 a.m.")).toBeDefined();
    expect(screen.getByText("(lựa chọn sai được giải thích)")).toBeDefined();
    expect(listCalls(fetchMock)[0]).toContain("status=PENDING");
  });

  it("lọc theo trạng thái và chủ đề", async () => {
    const fetchMock = mockApi();
    render(<ExplanationReview />);
    const user = userEvent.setup();
    await screen.findByText("Lý do đúng");

    await user.selectOptions(screen.getByLabelText("Lọc theo trạng thái"), "APPROVED");
    await user.selectOptions(screen.getByLabelText("Lọc theo chủ đề"), "t1");

    await vi.waitFor(() => {
      const last = listCalls(fetchMock).at(-1) ?? "";
      expect(last).toContain("status=APPROVED");
      expect(last).toContain("topicId=t1");
    });
  });

  it("nút Duyệt và Loại gọi đúng API", async () => {
    const fetchMock = mockApi();
    render(<ExplanationReview />);
    const user = userEvent.setup();
    await screen.findByText("Lý do đúng");

    await user.click(screen.getByRole("button", { name: /Duyệt/ }));
    await user.click(screen.getByRole("button", { name: /Loại/ }));

    const posts = fetchMock.mock.calls.filter(([, init]) => init?.method === "POST").map(([url]) => url);
    expect(posts).toEqual(["/api/teacher/ai-explanations/e1/approve", "/api/teacher/ai-explanations/e1/reject"]);
  });

  it("sửa nội dung rồi lưu bằng PATCH", async () => {
    const fetchMock = mockApi();
    render(<ExplanationReview />);
    const user = userEvent.setup();
    await screen.findByText("Lý do đúng");

    await user.click(screen.getByRole("button", { name: /Sửa/ }));
    const form = screen.getByRole("form", { name: "Sửa lời giải thích" });
    const keyPoint = within(form).getByLabelText("Điểm cần nhớ");
    await user.clear(keyPoint);
    await user.type(keyPoint, "Điểm mới");
    await user.click(within(form).getByRole("button", { name: "Lưu" }));

    await vi.waitFor(() => {
      const patch = fetchMock.mock.calls.find(([, init]) => init?.method === "PATCH");
      expect(patch?.[0]).toBe("/api/teacher/ai-explanations/e1");
      expect(JSON.parse(patch?.[1]?.body as string)).toEqual({ content: { ...item.content, keyPoint: "Điểm mới" } });
    });
  });
});
