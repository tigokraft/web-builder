import type {
  CanvasState,
  Comment,
  CommentTarget,
  CommentTriage,
  Review,
  ReviewDecision,
  ChangeEventData,
  Inspiration,
  InspirationCapture,
  InspirationRegion,
} from "./types";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, init);
  if (!res.ok) {
    const errorText = await res.text().catch(() => "");
    throw new Error(`API error ${res.status}: ${errorText || res.statusText}`);
  }
  if (res.status === 204) {
    return undefined as unknown as T;
  }
  const text = await res.text();
  if (!text) {
    return undefined as unknown as T;
  }
  return JSON.parse(text) as T;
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

export interface IconUploadResult {
  id: string;
  name: string;
  added: number;
  icons: number;
  license: string;
  licenseStatus: "allowed" | "attribution" | "approval";
  skipped: Array<{ file: string; reason: string }>;
}

function base64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** Sends dropped SVGs, zips and license files to the design server as one set. */
export async function uploadIcons(files: Array<{ path: string; file: File }>, name?: string): Promise<IconUploadResult> {
  const body = {
    ...(name ? { name } : {}),
    files: await Promise.all(files.map(async (f) => ({ path: f.path, data: base64(new Uint8Array(await f.file.arrayBuffer())) }))),
  };
  const res = await fetch("/api/icons/uploads", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as Partial<IconUploadResult> & { error?: string };
  if (!res.ok) throw new Error(json.error ?? `Upload failed (${res.status})`);
  return json as IconUploadResult;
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
  patch: { resolved?: boolean; body?: string; triage?: CommentTriage | null }
): Promise<Comment> {
  return request<Comment>(`/api/comments/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(patch),
  });
}

export interface LockNodesResult {
  ids: string[];
  checkpointId: string;
}

async function postStateAction(path: string, body: unknown): Promise<LockNodesResult> {
  const res = await fetch(path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const text = await res.text().catch(() => "");
  if (!res.ok) {
    let serverMessage = "";
    if (text) {
      try {
        const parsed = JSON.parse(text) as { error?: unknown };
        if (typeof parsed.error === "string" && parsed.error.length > 0) {
          serverMessage = parsed.error;
        }
      } catch {
        serverMessage = text;
      }
    }
    throw new Error(
      serverMessage || text || res.statusText || `API error ${res.status}`
    );
  }
  return JSON.parse(text) as LockNodesResult;
}

export async function lockNodes(
  ids: string[],
  reason: string
): Promise<LockNodesResult> {
  return postStateAction("/api/state/lock", { ids, reason });
}

export async function unlockNodes(ids: string[]): Promise<LockNodesResult> {
  return postStateAction("/api/state/unlock", { ids });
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

export async function uploadInspirationImage(data: {
  fileName: string;
  dataBase64: string;
  notes?: string;
}): Promise<Inspiration> {
  return request<Inspiration>("/api/inspiration/images", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  });
}

export async function addInspirationUrl(data: {
  url: string;
  notes?: string;
}): Promise<Inspiration> {
  return request<Inspiration>("/api/inspiration/urls", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  });
}

export async function saveInspirationRegions(
  id: string,
  regions: InspirationRegion[]
): Promise<Inspiration> {
  return request<Inspiration>(
    `/api/inspiration/${encodeURIComponent(id)}/regions`,
    {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ regions }),
    }
  );
}

export async function updateInspirationNotes(
  id: string,
  notes: string
): Promise<Inspiration> {
  return request<Inspiration>(`/api/inspiration/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ notes }),
  });
}

export async function deleteInspiration(id: string): Promise<void> {
  return request<void>(`/api/inspiration/${encodeURIComponent(id)}`, {
    method: "DELETE",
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
