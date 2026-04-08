import { AppError, normalizeError } from "./errors.js";

export type WrappedResponse<T> = {
  ok: boolean;
  data: T | null;
  error: { code: string; message: string; detail?: string } | null;
};

export function wrapOk<T>(data: T): WrappedResponse<T> {
  return { ok: true, data, error: null };
}

export function wrapError(err: AppError): WrappedResponse<null> {
  return {
    ok: false,
    data: null,
    error: {
      code: err.code,
      message: err.message,
      detail: err.detail
    }
  };
}

export function toToolResult<T>(data: T) {
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(wrapOk(data), null, 2)
      }
    ]
  };
}

export function toToolError(err: unknown) {
  const normalized = normalizeError(err);
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(wrapError(normalized), null, 2)
      }
    ],
    isError: true
  };
}
