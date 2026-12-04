// Idempotent event ingestion + projection into read-models.
// Safe to call many times with the same log (webhook retries, reconciler re-scans).
import type { Db } from "../lib/db.ts";
import { logger } from "../lib/logger.ts";
import type { DecodedLog } from "./decode.ts";

export type IngestSource = "WEBHOOK" | "RECONCILER";
export type IngestResult = "applied" | "deferred";

type Tx = Parameters<Parameters<Db["$transaction"]>[0]>[0];

export async function ingest(db: Db, ev: DecodedLog, source: IngestSource): Promise<IngestResult> {
  return db.$transaction(async (tx) => {
    const existing = await tx.chainEvent.findUnique({ where: { id: ev.id } });
    if (existing && existing.blockHash !== ev.blockHash) {
      // Same tx re-included in a different block after a reorg: drop the stale version (cascades to read-models).
      await tx.chainEvent.delete({ where: { id: ev.id } });
    }
    const confirmed = source === "RECONCILER";
    await tx.chainEvent.upsert({
      where: { id: ev.id },
      create: {
        id: ev.id,
        eventName: ev.name,
        blockNumber: ev.blockNumber,
        blockHash: ev.blockHash,
        blockTimestamp: new Date(ev.blockTimestamp * 1000),
        txHash: ev.txHash,
        logIndex: ev.logIndex,
        args: ev.args,
        source,
        confirmed,
      },
      update: confirmed ? { confirmed: true } : {},
    });
    return project(tx, ev);
  });
}

async function project(tx: Tx, ev: DecodedLog): Promise<IngestResult> {
  switch (ev.name) {
    case "TaskCreated": {
      const a = ev.args;
      const data = {
        poster: a.poster,
        title: a.title,
        description: a.description,
        rewardWei: a.reward,
        deadline: new Date(a.deadline * 1000),
        blockNumber: ev.blockNumber,
        txHash: ev.txHash,
        createdAt: new Date(ev.blockTimestamp * 1000),
        createdEventId: ev.id,
      };
      await tx.task.upsert({ where: { id: a.taskId }, create: { id: a.taskId, ...data }, update: data });
      return "applied";
    }
    case "WorkSubmitted": {
      const a = ev.args;
      if (!(await tx.task.findUnique({ where: { id: a.taskId } }))) return defer(ev);

      const workerClash = await tx.submission.findUnique({ where: { taskId_worker: { taskId: a.taskId, worker: a.worker } } });
      if (workerClash && workerClash.id !== ev.id) {
        await tx.submission.delete({ where: { id: workerClash.id } });
      }
      const subIdClash = await tx.submission.findUnique({ where: { taskId_subId: { taskId: a.taskId, subId: a.submissionId } } });
      if (subIdClash && subIdClash.id !== ev.id) {
        await tx.submission.delete({ where: { id: subIdClash.id } });
      }

      await tx.submission.upsert({
        where: { id: ev.id },
        create: {
          id: ev.id,
          taskId: a.taskId,
          subId: a.submissionId,
          worker: a.worker,
          proofUrl: a.proofUrl,
          blockNumber: ev.blockNumber,
          txHash: ev.txHash,
          submittedAt: new Date(ev.blockTimestamp * 1000),
        },
        update: {},
      });
      return "applied";
    }
    case "TaskApproved": {
      const a = ev.args;
      if (!(await tx.task.findUnique({ where: { id: a.taskId } }))) return defer(ev);
      const clash = await tx.taskSettlement.findUnique({ where: { taskId: a.taskId } });
      if (clash && clash.id !== ev.id) {
        await tx.taskSettlement.delete({ where: { id: clash.id } });
      }
      await tx.taskSettlement.upsert({
        where: { id: ev.id },
        create: {
          id: ev.id,
          taskId: a.taskId,
          kind: "COMPLETED",
          recipient: a.winner,
          winningSubId: a.submissionId,
          amountWei: a.reward,
          blockNumber: ev.blockNumber,
          txHash: ev.txHash,
          settledAt: new Date(ev.blockTimestamp * 1000),
        },
        update: {},
      });
      return "applied";
    }
    case "TaskCancelled": {
      const a = ev.args;
      if (!(await tx.task.findUnique({ where: { id: a.taskId } }))) return defer(ev);
      const clash = await tx.taskSettlement.findUnique({ where: { taskId: a.taskId } });
      if (clash && clash.id !== ev.id) {
        await tx.taskSettlement.delete({ where: { id: clash.id } });
      }
      await tx.taskSettlement.upsert({
        where: { id: ev.id },
        create: {
          id: ev.id,
          taskId: a.taskId,
          kind: "CANCELLED",
          recipient: a.poster,
          winningSubId: null,
          amountWei: a.refundedAmount,
          blockNumber: ev.blockNumber,
          txHash: ev.txHash,
          settledAt: new Date(ev.blockTimestamp * 1000),
        },
        update: {},
      });
      return "applied";
    }
  }
}

function defer(ev: DecodedLog): IngestResult {
  // The parent record this event refers to is not indexed yet - out-of-order delivery.
  // The raw event is stored; the reconciler re-applies it when it processes the block range in order.
  logger.warn({ event: ev.name, id: ev.id, args: ev.args }, "projection deferred: parent record not indexed yet");
  return "deferred";
}
