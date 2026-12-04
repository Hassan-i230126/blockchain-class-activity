import { Router } from "express";
import { z } from "zod";
import type { Db } from "../lib/db.ts";
import { deriveTaskStatus } from "./dto.ts";

const listQuery = z.object({
  status: z.enum(["open", "expired", "completed", "cancelled"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
const idParam = z.object({ id: z.coerce.number().int().positive() });
const pageQuery = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(25) });

export function tasksRouter(db: Db) {
  const r = Router();

  // GET /api/tasks?status=open&page=1&pageSize=20
  r.get("/", async (req, res) => {
    const q = listQuery.parse(req.query);
    const now = new Date();
    const where =
      q.status === "completed" ? { settlement: { is: { kind: "COMPLETED" as const } } }
      : q.status === "cancelled" ? { settlement: { is: { kind: "CANCELLED" as const } } }
      : q.status === "expired" ? { settlement: { is: null }, deadline: { lte: now } }
      : q.status === "open" ? { settlement: { is: null }, deadline: { gt: now } }
      : {};

    const [total, rows] = await Promise.all([
      db.task.count({ where }),
      db.task.findMany({
        where,
        orderBy: { id: "desc" },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: {
          settlement: { select: { kind: true, recipient: true } },
          createdEvent: { select: { confirmed: true } },
          _count: { select: { submissions: true } },
        },
      }),
    ]);

    res.json({
      page: q.page,
      pageSize: q.pageSize,
      total,
      items: rows.map((t) => ({
        id: t.id,
        poster: t.poster,
        title: t.title,
        description: t.description,
        rewardWei: t.rewardWei,
        deadline: t.deadline,
        status: deriveTaskStatus(t, now),
        winner: t.settlement?.kind === "COMPLETED" ? t.settlement.recipient : null,
        submissionCount: t._count.submissions,
        createdAt: t.createdAt,
        createdTx: t.txHash,
        confirmed: t.createdEvent.confirmed,
      })),
    });
  });

  // GET /api/tasks/:id -> task details + submissions + settlement
  r.get("/:id", async (req, res) => {
    const { id } = idParam.parse(req.params);
    const t = await db.task.findUnique({
      where: { id },
      include: {
        createdEvent: { select: { confirmed: true } },
        settlement: { include: { event: { select: { confirmed: true } } } },
        submissions: {
          orderBy: { subId: "asc" },
          include: { event: { select: { confirmed: true } } },
        },
      },
    });
    if (!t) {
      res.status(404).json({ error: `task ${id} not found` });
      return;
    }

    const winningSubId = t.settlement?.kind === "COMPLETED" ? t.settlement.winningSubId : null;
    const pendingSubmissions = t.submissions.filter((s) => !s.event.confirmed).length;
    const pendingActions =
      (t.createdEvent.confirmed ? 0 : 1) + pendingSubmissions + (t.settlement && !t.settlement.event.confirmed ? 1 : 0);

    res.json({
      id: t.id,
      poster: t.poster,
      title: t.title,
      description: t.description,
      rewardWei: t.rewardWei,
      deadline: t.deadline,
      status: deriveTaskStatus(t),
      createdAt: t.createdAt,
      createdTx: t.txHash,
      blockNumber: t.blockNumber,
      confirmed: t.createdEvent.confirmed,
      submissionCount: t.submissions.length,
      pendingActions,
      settlement: t.settlement
        ? {
            kind: t.settlement.kind,
            recipient: t.settlement.recipient,
            winningSubId: t.settlement.winningSubId,
            amountWei: t.settlement.amountWei,
            txHash: t.settlement.txHash,
            blockNumber: t.settlement.blockNumber,
            settledAt: t.settlement.settledAt,
            confirmed: t.settlement.event.confirmed,
          }
        : null,
      submissions: t.submissions.map((s) => ({
        subId: s.subId,
        worker: s.worker,
        proofUrl: s.proofUrl,
        blockNumber: s.blockNumber,
        txHash: s.txHash,
        submittedAt: s.submittedAt,
        confirmed: s.event.confirmed,
        isWinner: winningSubId === s.subId,
      })),
    });
  });

  // GET /api/tasks/:id/submissions?page=1
  r.get("/:id/submissions", async (req, res) => {
    const { id } = idParam.parse(req.params);
    const q = pageQuery.parse(req.query);
    const task = await db.task.findUnique({ where: { id }, include: { settlement: { select: { kind: true, winningSubId: true } } } });
    if (!task) {
      res.status(404).json({ error: `task ${id} not found` });
      return;
    }
    const winningSubId = task.settlement?.kind === "COMPLETED" ? task.settlement.winningSubId : null;
    const [total, items] = await Promise.all([
      db.submission.count({ where: { taskId: id } }),
      db.submission.findMany({
        where: { taskId: id },
        orderBy: { subId: "asc" },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: { event: { select: { confirmed: true } } },
      }),
    ]);

    res.json({
      page: q.page,
      pageSize: q.pageSize,
      total,
      items: items.map((s) => ({
        subId: s.subId,
        worker: s.worker,
        proofUrl: s.proofUrl,
        blockNumber: s.blockNumber,
        txHash: s.txHash,
        submittedAt: s.submittedAt,
        confirmed: s.event.confirmed,
        isWinner: winningSubId === s.subId,
      })),
    });
  });

  return r;
}
