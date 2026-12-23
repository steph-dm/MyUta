import type { TypedDocumentNode } from "@graphql-typed-document-node/core";
import { print, type GraphQLFormattedError } from "graphql";
import { GRAPHQL_URL, isAccountChanged, requestHeaders, sessionEvents } from "./apollo";
import { UploadError } from "./errors";

const DEFAULT_MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/**
 * Runs a mutation with one file, following the GraphQL multipart request spec.
 * Throws UploadError for GraphQL errors (handled like Apollo errors by lib/errors).
 */
export async function uploadMutation<TData, TVars extends Record<string, unknown>>(
  document: TypedDocumentNode<TData, TVars>,
  variables: Omit<TVars, keyof TVars> & Record<string, unknown>,
  fileVariable: keyof TVars & string,
  file: File,
  maxUploadBytes = DEFAULT_MAX_UPLOAD_BYTES,
): Promise<TData> {
  const body = new FormData();
  body.append(
    "operations",
    JSON.stringify({ query: print(document), variables: { ...variables, [fileVariable]: null } }),
  );
  body.append("map", JSON.stringify({ 0: [`variables.${fileVariable}`] }));
  body.append("0", file, file.name);
  let res: Response;
  try {
    res = await fetch(GRAPHQL_URL, {
      method: "POST",
      credentials: "include",
      headers: requestHeaders(),
      body,
    });
  } catch {
    sessionEvents.emit("unavailable");
    throw new UploadError([{ message: "Network error", extensions: { code: "NETWORK_ERROR" } }]);
  }
  const json = (await res.json().catch(() => ({}))) as {
    data?: TData;
    errors?: GraphQLFormattedError[];
  };
  if (json.errors?.length) {
    if (isAccountChanged(json.errors)) sessionEvents.emit("switched");
    if (json.errors.some((e) => e.extensions?.code === "UNAUTHENTICATED")) {
      sessionEvents.emit("expired");
    }
    if (json.errors.some((e) => e.extensions?.code === "SERVICE_UNAVAILABLE")) {
      sessionEvents.emit("unavailable");
    }
    throw new UploadError(json.errors);
  }
  if (res.status === 401) {
    sessionEvents.emit("expired");
    throw new UploadError([{ message: "Unauthorized", extensions: { code: "UNAUTHENTICATED" } }]);
  }
  if (res.status === 413) {
    throw new UploadError([
      {
        message: "Payload too large",
        extensions: { code: "PAYLOAD_TOO_LARGE", maxBytes: maxUploadBytes },
      },
    ]);
  }
  if (res.status === 500 || res.status === 503) {
    sessionEvents.emit("unavailable");
    throw new UploadError([
      { message: "Service unavailable", extensions: { code: "SERVICE_UNAVAILABLE" } },
    ]);
  }
  if (!json.data)
    throw new UploadError([
      { message: "Upload failed", extensions: { code: "INTERNAL_SERVER_ERROR" } },
    ]);
  return json.data;
}
