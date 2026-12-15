import { test } from "node:test";
import assert from "node:assert/strict";
import { extractDraft } from "../server/assistant.js";
const draft = {
  bloodGroup: "O+",
  units: 2,
  urgency: null,
  radiusKm: null,
  purpose: null,
  area: "Adyar",
  requestedTimeText: "this evening",
  missingFields: [],
};
test("Gemini adapter extracts a review-only draft and derives missing fields", async () => {
  let request;
  const result = await extractDraft("Need 2 O+ units near Adyar this evening", {
    key: "test-only",
    fetchFn: async (url, opts) => {
      request = { url, opts };
      return {
        ok: true,
        json: async () => ({
          candidates: [
            { content: { parts: [{ text: JSON.stringify(draft) }] } },
          ],
        }),
      };
    },
  });
  assert.equal(result.requiresConfirmation, true);
  assert.deepEqual(result.draft.missingFields, [
    "urgency",
    "radiusKm",
    "purpose",
  ]);
  assert.ok(request.opts.headers["x-goog-api-key"]);
  assert.ok(!request.url.includes("test-only"));
  assert.ok(JSON.parse(request.opts.body).generationConfig.responseJsonSchema);
});
test("unconfigured, provider failure and invalid output fail safely", async () => {
  await assert.rejects(
    () => extractDraft("request", { key: "" }),
    (e) => e.status === 503,
  );
  await assert.rejects(
    () =>
      extractDraft("request", {
        key: "test",
        fetchFn: async () => ({ ok: false }),
      }),
    (e) => e.status === 502,
  );
  await assert.rejects(
    () =>
      extractDraft("request", {
        key: "test",
        fetchFn: async () => ({
          ok: true,
          json: async () => ({
            candidates: [
              {
                content: { parts: [{ text: '{"units":999,"publish":true}' }] },
              },
            ],
          }),
        }),
      }),
    (e) => e.status === 502,
  );
});

test("a provider timeout fails with a clear message instead of a generic error", async () => {
  await assert.rejects(
    () =>
      extractDraft("request", {
        key: "test",
        timeoutMs: 5,
        fetchFn: async () => {
          const e = Error("The operation was aborted due to timeout");
          e.name = "TimeoutError";
          throw e;
        },
      }),
    (e) => e.status === 504 && /request form/.test(e.message),
  );
});

test("a retryable provider error is retried once and can still succeed", async () => {
  let calls = 0;
  const result = await extractDraft("Need 2 O+ units", {
    key: "test",
    fetchFn: async () => {
      calls++;
      if (calls === 1) return { ok: false, status: 503 };
      return {
        ok: true,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      bloodGroup: "O+",
                      units: 2,
                      urgency: null,
                      radiusKm: null,
                      purpose: null,
                      area: null,
                      requestedTimeText: null,
                      missingFields: [],
                    }),
                  },
                ],
              },
            },
          ],
        }),
      };
    },
  });
  assert.equal(calls, 2);
  assert.equal(result.draft.bloodGroup, "O+");
});

test("an exhausted quota is not retried and says so", async () => {
  let calls = 0;
  await assert.rejects(
    () =>
      extractDraft("request", {
        key: "test",
        fetchFn: async () => {
          calls++;
          return { ok: false, status: 429 };
        },
      }),
    (e) =>
      e.status === 429 &&
      /quota/.test(e.message) &&
      /request form/.test(e.message),
  );
  assert.equal(calls, 1);
});
