// End-to-end backend tests: Alchemy webhook -> PostgreSQL -> REST API, plus reconciler confirmation and reorg handling.
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import { Reconciler } from "../src/indexer/reconciler.ts";
import { blockHash, db, encodeLog, FakeChain, now, resetDb, txHash, webhookDelivery } from "./helpers.ts";

const POSTER = "0x00000000000000000000000000000000000000a1";
const WORKER_1 = "0x00000000000000000000000000000000000000b2";
const WORKER_2 = "0x00000000000000000000000000000000000000c3";
const REWARD = 10n ** 17n; // 0.1 ETH

function setup() {
  const chain = new FakeChain();
  const reconciler = new Reconciler(db, chain, { deployBlock: 100, confirmations: 2, logChunkBlocks: 10, maxBlocksPerTick: 1000, intervalMs: 1000 });
  const app = createApp({ db, chain, getLastConfirmedBlock: () => reconciler.lastConfirmedBlock() });
  return { chain, reconciler, app };
}

const taskCreated = (id: number, block: number, deadlineOffset = 3600) =>
  encodeLog("TaskCreated", [id, POSTER, "Build DApp UI", "Implement TaskBounty pages in React", REWARD, now() + deadlineOffset], block);

async function deliver(app: ReturnType<typeof setup>["app"], id: string, block: number, logs: ReturnType<typeof encodeLog>[], hash?: string) {
  const { body, signature } = webhookDelivery(id, block, logs, hash);
  return request(app).post("/webhooks/alchemy").set("content-type", "application/json").set("x-alchemy-signature", signature).send(body);
}

beforeEach(resetDb);
afterAll(() => db.$disconnect());

describe("Alchemy webhook ingestion", () => {
  it("indexes tasks, submissions, and approvals from signed deliveries and serves them via the API", async () => {
    const { app } = setup();
    expect((await deliver(app, "whevt_1", 101, [taskCreated(1, 101)])).status).toBe(200);
    expect(
      (
        await deliver(app, "whevt_2", 102, [
          encodeLog("WorkSubmitted", [1, 1, WORKER_1, "https://github.com/org/repo/pull/1"], 102, 0),
          encodeLog("WorkSubmitted", [1, 2, WORKER_2, "https://github.com/org/repo/pull/2"], 102, 1),
        ])
      ).status,
    ).toBe(200);

    const openList = await request(app).get("/api/tasks?status=open");
    expect(openList.body.total).toBe(1);
    expect(openList.body.items[0]).toMatchObject({
      id: 1,
      title: "Build DApp UI",
      rewardWei: REWARD.toString(),
      status: "open",
      submissionCount: 2,
      confirmed: false,
    });

    expect((await deliver(app, "whevt_3", 103, [encodeLog("TaskApproved", [1, 2, WORKER_2, REWARD], 103)])).status).toBe(200);

    const detail = await request(app).get("/api/tasks/1");
    expect(detail.body.status).toBe("completed");
    expect(detail.body.pendingActions).toBe(4); // 1 TaskCreated + 2 WorkSubmitted + 1 TaskApproved
    expect(detail.body.settlement).toMatchObject({ kind: "COMPLETED", recipient: WORKER_2, winningSubId: 2, confirmed: false });
    expect(detail.body.submissions[1]).toMatchObject({ subId: 2, worker: WORKER_2, isWinner: true });

    const account = await request(app).get(`/api/accounts/${WORKER_2}`);
    expect(account.body.totalEarnedWei).toBe(REWARD.toString());
    expect(account.body.submissions[0]).toMatchObject({ taskId: 1, isWinner: true, confirmed: false });
  });

  it("rejects forged deliveries", async () => {
    const { app } = setup();
    const { body } = webhookDelivery("whevt_x", 101, [taskCreated(1, 101)]);
    const res = await request(app).post("/webhooks/alchemy").set("content-type", "application/json").set("x-alchemy-signature", "00".repeat(32)).send(body);
    expect(res.status).toBe(401);
    expect(await db.task.count()).toBe(0);
  });

  it("is idempotent: a retried delivery changes nothing", async () => {
    const { app } = setup();
    const logs = [taskCreated(1, 101)];
    await deliver(app, "whevt_1", 101, logs);
    const again = await deliver(app, "whevt_1", 101, logs);
    expect(again.body).toEqual({ ok: true, duplicate: true });
    expect(await db.chainEvent.count()).toBe(1);
  });

  it("defers a submission that arrives before its task, and the reconciler repairs it", async () => {
    const { app, chain, reconciler } = setup();
    const task = taskCreated(1, 101);
    const sub = encodeLog("WorkSubmitted", [1, 1, WORKER_1, "https://github.com/org/repo/pull/1"], 102);
    await deliver(app, "whevt_s", 102, [sub]); // out of order
    expect(await db.submission.count()).toBe(0);

    chain.logs = [task, sub];
    chain.head = 110;
    await reconciler.tick();
    expect(await db.submission.count()).toBe(1);
  });
});

describe("Reconciler", () => {
  it("backfills history from the deploy block and confirms events", async () => {
    const { chain, reconciler, app } = setup();
    chain.logs = [
      taskCreated(1, 101),
      encodeLog("WorkSubmitted", [1, 1, WORKER_1, "https://github.com/org/repo/pull/1"], 105),
      encodeLog("TaskApproved", [1, 1, WORKER_1, REWARD], 130),
    ];
    chain.head = 131; // confirmations = 2 -> safe head 129
    const r = await reconciler.tick();
    expect(r).toMatchObject({ from: 100, to: 129 });
    expect((await request(app).get("/api/tasks/1")).body.status).toBe("open"); // block 130 not final yet
    expect(await db.chainEvent.count({ where: { confirmed: false } })).toBe(0);

    chain.head = 140;
    await reconciler.tick();
    const detail = await request(app).get("/api/tasks/1");
    expect(detail.body.status).toBe("completed");
    expect(detail.body.pendingActions).toBe(0);
  });

  it("reverts an unconfirmed webhook approval that was reorged out of the canonical chain", async () => {
    const { app, chain, reconciler } = setup();
    const task = taskCreated(1, 101);
    const sub = encodeLog("WorkSubmitted", [1, 1, WORKER_1, "https://github.com/org/repo/pull/1"], 102);
    const orphanApproval = encodeLog("TaskApproved", [1, 1, WORKER_1, REWARD], 105, 0, blockHash(105, "f")); // on a fork
    await deliver(app, "whevt_t", 101, [task]);
    await deliver(app, "whevt_s", 102, [sub]);
    await deliver(app, "whevt_o", 105, [orphanApproval], blockHash(105, "f"));
    expect((await request(app).get("/api/tasks/1")).body.status).toBe("completed");

    chain.logs = [task, sub]; // canonical chain: approval never happened
    chain.head = 120;
    const r = await reconciler.tick();
    expect(r?.removed).toBe(1);
    expect((await request(app).get("/api/tasks/1")).body.status).toBe("open");
  });

  it("ignores late webhook retries for blocks already finalized", async () => {
    const { app, chain, reconciler } = setup();
    chain.logs = [taskCreated(1, 101)];
    chain.head = 150;
    await reconciler.tick(); // finalized up to 148
    await deliver(app, "whevt_late", 120, [encodeLog("WorkSubmitted", [1, 1, WORKER_1, "https://late.example"], 120, 0, blockHash(120), txHash())]);
    expect(await db.submission.count()).toBe(0); // reconciler data is authoritative for finalized blocks
  });
});

describe("API validation & stats", () => {
  it("returns 400 for invalid input and 404 for unknown resources", async () => {
    const { app } = setup();
    expect((await request(app).get("/api/tasks/abc")).status).toBe(400);
    expect((await request(app).get("/api/tasks?pageSize=1000")).status).toBe(400);
    expect((await request(app).get("/api/accounts/not-an-address")).status).toBe(400);
    expect((await request(app).get("/api/tasks/999")).status).toBe(404);
    expect((await request(app).get("/api/nope")).status).toBe(404);
  });

  it("tracks expired and cancelled tasks as well as global stats", async () => {
    const { app } = setup();
    await deliver(app, "whevt_1", 101, [taskCreated(1, 101, -60)]);
    const expired = await request(app).get("/api/tasks?status=expired");
    expect(expired.body.total).toBe(1);

    await deliver(app, "whevt_2", 102, [encodeLog("TaskCancelled", [1, POSTER, REWARD], 102)]);
    const cancelled = await request(app).get("/api/tasks?status=cancelled");
    expect(cancelled.body.total).toBe(1);

    const stats = await request(app).get("/api/stats");
    expect(stats.body).toMatchObject({ tasks: 1, openTasks: 0, completedTasks: 0, submissions: 0, totalRewardWei: REWARD.toString(), paidOutWei: "0" });
  });
});
