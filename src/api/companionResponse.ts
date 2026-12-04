// Native pinned requests return a complete body, while readJSON expects a
// streaming Response. This shim exposes one chunk so both paths share a reader.
export function companionResponse(status: number, body: string, contentType = ''): Response {
  const bytes = new TextEncoder().encode(body);
  const headers = new Headers(contentType ? { 'content-type': contentType } : {});
  return {
    ok: status >= 200 && status < 300,
    status,
    headers,
    text: async () => body,
    json: async () => JSON.parse(body),
    body: {
      getReader() {
        let sent = false;
        return {
          read: async () => sent ? { done: true, value: undefined } : (sent = true, { done: false, value: bytes }),
          cancel: async () => { sent = true; },
        };
      },
    },
  } as unknown as Response;
}
