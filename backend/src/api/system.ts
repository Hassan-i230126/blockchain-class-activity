import { Router } from "express";
import { env } from "../config/env.ts";
import type { ChainReader } from "../lib/chain.ts";
import type { Db } from "../lib/db.ts";

const sumWei = (rows: { rewardWei?: string; amountWei?: string }[]) =>
  rows.reduce((sum, row) => sum + BigInt(row.rewardWei ?? row.amountWei ?? "0"), 0n).toString();

export function systemRouter(db: Db, chain: ChainReader, getLastConfirmedBlock: () => Promise<number>) {
  const r = Router();

  // Liveness: the process is up.
  r.get("/health", (_req, res) => {
    res.json({ ok: true });
  });

  // Readiness: dependencies reachable (use for load balancers / orchestrators).
  r.get("/ready", async (_req, res) => {
    const withTimeout = <T>(p: Promise<T>) => Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), 5_000))]);
    const [dbOk, head] = await Promise.allSettled([withTimeout(db.$queryRaw`SELECT 1`), withTimeout(chain.getBlockNumber())]);
    const ok = dbOk.status === "fulfilled" && head.status === "fulfilled";
    res.status(ok ? 200 : 503).json({ ok, database: dbOk.status === "fulfilled", rpc: head.status === "fulfilled" });
  });

  // GET /api/stats -> global numbers + indexer sync status
  r.get("/api/stats", async (_req, res) => {
    const now = new Date();
    const [tasks, openTasks, completedTasks, submissions, allRewards, paidSettlements, lastConfirmedBlock, head] = await Promise.all([
      db.task.count(),
      db.task.count({ where: { settlement: { is: null }, deadline: { gt: now } } }),
      db.taskSettlement.count({ where: { kind: "COMPLETED" } }),
      db.submission.count(),
      db.task.findMany({ select: { rewardWei: true } }),
      db.taskSettlement.findMany({ where: { kind: "COMPLETED" }, select: { amountWei: true } }),
      getLastConfirmedBlock(),
      chain.getBlockNumber().catch(() => null),
    ]);

    res.json({
      tasks,
      openTasks,
      completedTasks,
      submissions,
      totalRewardWei: sumWei(allRewards),
      paidOutWei: sumWei(paidSettlements),
      chainId: env.chainId,
      contract: env.contractAddress,
      sync: { lastConfirmedBlock, chainHead: head, lagBlocks: head === null ? null : head - lastConfirmedBlock, webhookEnabled: env.webhookEnabled },
    });
  });

  return r;
}
