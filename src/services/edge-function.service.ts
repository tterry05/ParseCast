import type { ProblemDetails } from "@/src/types";
import type { FunctionInvokeOptions } from "@supabase/supabase-js";

import { buildAnonymousDeviceHeader } from "@/src/services/anonymous-device.service";
import { supabase } from "@/src/services/supabase";

type ProblemMetadata = Partial<Omit<ProblemDetails, "status" | "title" | "detail" | "type">>;

interface MapFunctionErrorOptions {
  metadataExtractor?: (payload: unknown) => ProblemMetadata | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object";
}

export function isProblemDetails(value: unknown): value is ProblemDetails {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.type === "string" &&
    typeof value.title === "string" &&
    typeof value.status === "number"
  );
}

export function mapProblem(
  status: number,
  title: string,
  detail: string,
  type: string,
  metadata?: ProblemMetadata
): ProblemDetails {
  return {
    status,
    title,
    detail,
    type,
    ...(metadata ?? {}),
  };
}

export function extractProblemDetail(payload: unknown): string | null {
  if (!isRecord(payload)) {
    return null;
  }

  const directKeys = ["detail", "message", "error", "msg"];
  for (const key of directKeys) {
    const value = payload[key];
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
  }

  const errors = payload.errors;
  if (!Array.isArray(errors)) {
    return null;
  }

  for (const item of errors) {
    if (typeof item === "string" && item.trim().length > 0) {
      return item.trim();
    }

    if (!isRecord(item)) {
      continue;
    }

    const nestedMessage = item.message;
    if (typeof nestedMessage === "string" && nestedMessage.trim().length > 0) {
      return nestedMessage.trim();
    }
  }

  return null;
}

export function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error) {
    const message = error.message.trim();
    if (message.length > 0) {
      return message;
    }
  }

  if (isRecord(error)) {
    const message = error.message;
    if (typeof message === "string") {
      const trimmed = message.trim();
      if (trimmed.length > 0) {
        return trimmed;
      }
    }
  }

  return fallback;
}

export async function mapFunctionError(
  error: unknown,
  options?: MapFunctionErrorOptions
): Promise<ProblemDetails> {
  if (isRecord(error) && "context" in error) {
    const context = error.context;
    if (context instanceof Response) {
      const responseStatus = context.status || 500;
      const responseTitle = context.statusText && context.statusText.trim().length > 0 ? context.statusText : "Request failed";

      try {
        const parsed = (await context.clone().json()) as unknown;
        if (isProblemDetails(parsed)) {
          const metadata = options?.metadataExtractor?.(parsed);
          if (metadata) {
            return {
              ...parsed,
              ...metadata,
            };
          }
          return parsed;
        }

        const extractedDetail = extractProblemDetail(parsed);
        if (extractedDetail) {
          const metadata = options?.metadataExtractor?.(parsed);
          return mapProblem(
            responseStatus,
            responseTitle,
            extractedDetail,
            "urn:parsecast:problems:function-request-failed",
            metadata ?? undefined
          );
        }
      } catch (parseError) {
        let textBody = "";
        try {
          textBody = (await context.clone().text()).trim();
        } catch {
          textBody = "";
        }

        const detail =
          parseError instanceof Error
            ? parseError.message
            : "The response body could not be parsed as JSON.";

        if (textBody.length > 0) {
          return mapProblem(
            responseStatus,
            responseTitle,
            textBody.slice(0, 300),
            "urn:parsecast:problems:function-request-failed"
          );
        }

        return mapProblem(
          responseStatus,
          responseTitle,
          `The edge function returned a non-JSON error response. ${detail}`,
          "urn:parsecast:problems:function-request-failed"
        );
      }

      return mapProblem(
        responseStatus,
        responseTitle,
        "The edge function returned an unexpected error payload.",
        "urn:parsecast:problems:function-request-failed"
      );
    }
  }

  const message = getErrorMessage(error, "The edge function invocation failed.");
  return mapProblem(500, "Function request failed", message, "urn:parsecast:problems:function-request-failed");
}

export async function invokeEdgeFunction<TResponse>(
  functionName: string,
  options?: FunctionInvokeOptions
): Promise<{ data: TResponse | null; error: unknown }> {
  try {
    const headers = await buildAnonymousDeviceHeader();
    return await supabase.functions.invoke<TResponse>(functionName, {
      ...options,
      headers: {
        ...(options?.headers ?? {}),
        ...headers,
      },
    });
  } catch (error) {
    return {
      data: null,
      error,
    };
  }
}
