import type {
  CanvasState,
  Comment,
  CommentTarget,
  Review,
  ReviewDecision,
  ChangeEventData,
  InspirationCapture,
} from "./types";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, init);
  if (!res.ok) {
    const errorText = await res.text().catch(() => "");
    throw new Error(`API error ${res.status}: ${errorText || res.statusText}`);
  }
  return (await res.json()) as T;
}

export interface FontUploadResult {
  id: string;
  family: string;
  license: string;
  warnings: string[];
}

/** Sends one dropped font file to the design server. */
export async function uploadFont(file: File): Promise<FontUploadResult> {
  const res = await fetch(`/api/fonts/uploads?name=${encodeURIComponent(file.name)}`, {
    method: "POST",
    headers: { "Content-Type": "application/octet-stream" },
    body: file,
  });
  const json = (await res.json().catch(() => ({}))) as Partial<FontUploadResult> & { error?: string };
  if (!res.ok) throw new Error(json.error ?? `Upload failed (${res.status})`);
  return json as FontUploadResult;
}

export async function getState(): Promise<CanvasState> {
  return request<CanvasState>("/api/state");
}

export async function getInspirationCapture(
  id: string
): Promise<InspirationCapture> {
  return request<InspirationCapture>(
    `/api/inspiration/${encodeURIComponent(id)}`
  );
}

export async function createComment(data: {
  target: CommentTarget;
  body: string;
  parentId?: string;
}): Promise<Comment> {
  return request<Comment>("/api/comments", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  });
}

export async function updateComment(
  id: string,
  patch: { resolved?: boolean; body?: string }
): Promise<Comment> {
  return request<Comment>(`/api/comments/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(patch),
  });
}

export async function deleteComment(id: string): Promise<void> {
  const res = await fetch(`/api/comments/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  if (!res.ok) {
    const errorText = await res.text().catch(() => "");
    throw new Error(`API error ${res.status}: ${errorText || res.statusText}`);
  }
}

export async function submitReview(
  id: string,
  decision: ReviewDecision
): Promise<Review> {
  return request<Review>(`/api/reviews/${encodeURIComponent(id)}/submit`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ decision }),
  });
}

export function subscribe(
  onChange: (data: ChangeEventData) => void
): () => void {
  const eventSource = new EventSource("/api/events");

  const handler = (event: MessageEvent) => {
    try {
      const parsed = JSON.parse(event.data) as ChangeEventData;
      onChange(parsed);
    } catch {
      onChange({ kind: "change" });
    }
  };

  eventSource.addEventListener("change", handler);
  eventSource.onmessage = handler;

  return () => {
    eventSource.removeEventListener("change", handler);
    eventSource.close();
  };
}
