import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { uploadParts } from "@/packages/stores/app-store/asset-library";

describe("asset-library uploadParts", () => {
  it("sends each operation its byte range, method, and headers", async () => {
    const calls: Array<{
      url: string;
      method?: string;
      headers: unknown;
      body: number[];
    }> = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push({
        url,
        method: init.method,
        headers: init.headers,
        body: [...(init.body as Uint8Array)],
      });
      return new Response(null, { status: 200 });
    }) as unknown as typeof fetch;

    await uploadParts(
      [
        {
          method: "PUT",
          url: "https://upload/1",
          offset: 0,
          length: 3,
          requestHeaders: [{ name: "Content-Type", value: "video/mp4" }],
        },
        { method: "PUT", url: "https://upload/2", offset: 3, length: 2 },
      ],
      Buffer.from([1, 2, 3, 4, 5]),
      { fetchImpl, concurrency: 1 }
    );

    assert.deepEqual(calls, [
      {
        url: "https://upload/1",
        method: "PUT",
        headers: { "Content-Type": "video/mp4" },
        body: [1, 2, 3],
      },
      { url: "https://upload/2", method: "PUT", headers: {}, body: [4, 5] },
    ]);
  });

  it("retries a failed part, then gives up after the retry budget", async () => {
    let attempts = 0;
    const flaky = (async () => {
      attempts++;
      return new Response(null, { status: attempts < 2 ? 500 : 200 });
    }) as unknown as typeof fetch;
    await uploadParts(
      [{ url: "https://upload/1", offset: 0, length: 1 }],
      Buffer.from([9]),
      { fetchImpl: flaky, retries: 2 }
    );
    assert.equal(attempts, 2);

    const broken = (async () =>
      new Response(null, { status: 500 })) as unknown as typeof fetch;
    await assert.rejects(
      uploadParts([{ url: "https://upload/1" }], Buffer.from([9]), {
        fetchImpl: broken,
        retries: 1,
      }),
      /failed: 500/
    );
  });
});
