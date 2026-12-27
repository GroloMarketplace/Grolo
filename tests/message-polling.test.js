import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

const SOURCE_PATH = new URL("../src/context/MessageContext.jsx", import.meta.url);
const POLL_INTERVAL_MS = 3000;

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function createWindowMock() {
  const listeners = new Map();
  return {
    addEventListener: (type, fn) => listeners.set(type, [...(listeners.get(type) ?? []), fn]),
    removeEventListener: (type, fn) => listeners.set(type, (listeners.get(type) ?? []).filter((item) => item !== fn)),
    dispatchEvent: (type) => (listeners.get(type) ?? []).forEach((fn) => fn()),
    listenerCount: (type) => (listeners.get(type) ?? []).length,
  };
}

// Mirrors the useEffect in src/context/MessageContext.jsx (lines 150-221):
// per-effect `cancelled` and `inFlight` flags, an initial load, a window focus
// listener, and a 3-second interval. `loadBatch` stands in for the Supabase
// conversation/message fetches; `onMessages` stands in for setMessages.
function createMessagePoller({ userId, windowMock, loadBatch, onMessages }) {
  let cancelled = false;
  let inFlight = false;

  const loadSupabaseMessages = async () => {
    if (cancelled || inFlight) return;
    inFlight = true;
    try {
      const messages = await loadBatch(userId);
      if (cancelled) return;
      onMessages(userId, messages);
    } catch {
      if (cancelled) return;
      onMessages(userId, []);
    } finally {
      inFlight = false;
    }
  };

  loadSupabaseMessages();
  const refreshOnFocus = () => loadSupabaseMessages();
  windowMock.addEventListener("focus", refreshOnFocus);
  const refreshTimer = setInterval(loadSupabaseMessages, POLL_INTERVAL_MS);

  return {
    cleanup() {
      cancelled = true;
      windowMock.removeEventListener("focus", refreshOnFocus);
      clearInterval(refreshTimer);
    },
    isInFlight: () => inFlight,
  };
}

const flushMicrotasks = () => new Promise((resolve) => setImmediate(resolve));

// --- Source-contract tests: pin the guard structure in the real file. ---

test("polling effect declares a per-effect in-flight guard", async () => {
  const source = await readFile(SOURCE_PATH, "utf8");
  assert.match(source, /let cancelled = false;\s*\n\s*let inFlight = false;/);
  assert.match(source, /const loadSupabaseMessages = async \(\) => \{\s*if \(cancelled \|\| inFlight\) return;\s*inFlight = true;/);
  assert.match(source, /\} finally \{\s*inFlight = false;\s*\}/);
});

test("polling interval remains 3 seconds with no retry loop", async () => {
  const source = await readFile(SOURCE_PATH, "utf8");
  assert.match(source, /setInterval\(loadSupabaseMessages, 3000\)/);
  assert.doesNotMatch(source, /setTimeout\(loadSupabaseMessages/);
});

test("cleanup clears the interval and removes the focus listener", async () => {
  const source = await readFile(SOURCE_PATH, "utf8");
  assert.match(source, /window\.addEventListener\("focus", refreshOnFocus\)/);
  assert.match(source, /window\.removeEventListener\("focus", refreshOnFocus\)/);
  assert.match(source, /clearInterval\(refreshTimer\)/);
});

// --- Behavioural tests: drive the mirrored polling lifecycle. ---

test("slow batch keeps later interval ticks from starting a second batch", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const windowMock = createWindowMock();
  const first = deferred();
  const batches = [first, deferred()];
  let calls = 0;
  const applied = [];
  const loadBatch = async () => { calls += 1; return batches[calls - 1]?.promise ?? Promise.resolve([]); };
  const poller = createMessagePoller({ userId: "user-a", windowMock, loadBatch, onMessages: (userId, m) => applied.push({ userId, m }) });

  assert.equal(calls, 1, "initial load starts one batch");
  assert.equal(poller.isInFlight(), true);

  t.mock.timers.tick(POLL_INTERVAL_MS);
  t.mock.timers.tick(POLL_INTERVAL_MS);
  assert.equal(calls, 1, "ticks are skipped while a batch is in flight");

  batches[0].resolve(["msg-1"]);
  await flushMicrotasks();
  assert.equal(poller.isInFlight(), false, "guard releases after the batch completes");
  assert.deepEqual(applied, [{ userId: "user-a", m: ["msg-1"] }]);

  t.mock.timers.tick(POLL_INTERVAL_MS);
  assert.equal(calls, 2, "polling resumes after the batch finishes");
  batches[1].resolve(["msg-2"]);
  await flushMicrotasks();
  assert.equal(applied.length, 2);

  poller.cleanup();
});

test("concurrent interval ticks and focus events never overlap batches", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const windowMock = createWindowMock();
  const first = deferred();
  const batches = [first, deferred()];
  let calls = 0;
  const loadBatch = async () => { calls += 1; return batches[calls - 1]?.promise ?? Promise.resolve([]); };
  const poller = createMessagePoller({ userId: "user-a", windowMock, loadBatch, onMessages: () => {} });

  windowMock.dispatchEvent("focus");
  t.mock.timers.tick(POLL_INTERVAL_MS);
  windowMock.dispatchEvent("focus");
  t.mock.timers.tick(POLL_INTERVAL_MS);
  assert.equal(calls, 1, "no trigger can start a second batch while one is pending");

  batches[0].resolve([]);
  await flushMicrotasks();
  t.mock.timers.tick(POLL_INTERVAL_MS);
  assert.equal(calls, 2, "a later tick starts the next batch");

  poller.cleanup();
});

test("window focus alone cannot start a second batch and is removed on cleanup", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const windowMock = createWindowMock();
  const first = deferred();
  const batches = [first, deferred()];
  let calls = 0;
  const loadBatch = async () => { calls += 1; return batches[calls - 1]?.promise ?? Promise.resolve([]); };
  const poller = createMessagePoller({ userId: "user-a", windowMock, loadBatch, onMessages: () => {} });

  assert.equal(windowMock.listenerCount("focus"), 1, "focus listener registered once");
  windowMock.dispatchEvent("focus");
  windowMock.dispatchEvent("focus");
  assert.equal(calls, 1, "focus does not overlap a running batch");

  batches[0].resolve([]);
  await flushMicrotasks();
  windowMock.dispatchEvent("focus");
  assert.equal(calls, 2, "focus starts a batch once the previous one finishes");

  poller.cleanup();
  assert.equal(windowMock.listenerCount("focus"), 0, "focus listener removed on cleanup");
  windowMock.dispatchEvent("focus");
  assert.equal(calls, 2, "no focus-triggered load after cleanup");
});

test("account switch lets user B poll immediately while user A's stale result is discarded", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const windowMockA = createWindowMock();
  const windowMockB = createWindowMock();
  const batchA = deferred();
  const batchB = deferred();
  let callsA = 0;
  let callsB = 0;
  const applied = [];
  const onMessages = (userId, m) => applied.push({ userId, m });

  const pollerA = createMessagePoller({ userId: "user-a", windowMock: windowMockA, loadBatch: async () => { callsA += 1; return batchA.promise; }, onMessages });
  assert.equal(callsA, 1);

  // Authentication changes to user B: old effect cleans up, new effect mounts.
  pollerA.cleanup();
  const pollerB = createMessagePoller({ userId: "user-b", windowMock: windowMockB, loadBatch: async () => { callsB += 1; return batchB.promise; }, onMessages });
  assert.equal(callsB, 1, "user B's first batch is not blocked by user A's in-flight guard");

  t.mock.timers.tick(POLL_INTERVAL_MS);
  assert.equal(callsA, 1, "user A's interval is cleared");
  assert.equal(callsB, 1, "user B's in-flight batch suppresses its own next tick");

  batchA.resolve(["stale-a-message"]);
  await flushMicrotasks();
  assert.deepEqual(applied.filter((entry) => entry.userId === "user-a"), [], "user A's late result is discarded");

  batchB.resolve(["b-message"]);
  await flushMicrotasks();
  assert.deepEqual(applied, [{ userId: "user-b", m: ["b-message"] }], "only user B's data is applied");

  pollerB.cleanup();
});

test("a failed batch releases the guard so polling continues", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const windowMock = createWindowMock();
  let calls = 0;
  const applied = [];
  const loadBatch = async () => {
    calls += 1;
    if (calls === 1) throw new Error("PGRST003");
    return ["recovered"];
  };
  const poller = createMessagePoller({ userId: "user-a", windowMock, loadBatch, onMessages: (userId, m) => applied.push(m) });

  await flushMicrotasks();
  assert.equal(poller.isInFlight(), false, "failure releases the in-flight guard");
  assert.deepEqual(applied, [[]], "error path applies the existing empty-state behaviour");

  t.mock.timers.tick(POLL_INTERVAL_MS);
  assert.equal(calls, 2, "a later tick can start a new batch after failure");
  await flushMicrotasks();
  assert.deepEqual(applied, [[], ["recovered"]]);

  poller.cleanup();
});

test("unmount clears the interval, removes focus, and discards late results", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const windowMock = createWindowMock();
  const pending = deferred();
  let calls = 0;
  const applied = [];
  const loadBatch = async () => { calls += 1; return pending.promise; };
  const poller = createMessagePoller({ userId: "user-a", windowMock, loadBatch, onMessages: (userId, m) => applied.push(m) });

  assert.equal(calls, 1);
  poller.cleanup();

  t.mock.timers.tick(POLL_INTERVAL_MS * 3);
  assert.equal(calls, 1, "cleared interval produces no further batches");
  assert.equal(windowMock.listenerCount("focus"), 0, "focus listener removed");
  windowMock.dispatchEvent("focus");
  assert.equal(calls, 1, "no new batch can start after unmount");

  pending.resolve(["late-result"]);
  await flushMicrotasks();
  assert.deepEqual(applied, [], "a response arriving after unmount never updates state");
});
