import { Router } from "express";
import { isAddress } from "ethers";
import { z } from "zod";
import type { Db } from "../lib/db.ts";
import { deriveTaskStatus } from "./dto.ts";

const address = z.string().refine((a) => isAddress(a), "invalid address").transform((a) => a.toLowerCase());

export function accountsRouter(db: Db) {
  const r = Router();

  // GET /api/accounts/:address -> tasks posted + submissions made + earnings summary
  r.get("/:address", async (req, res) => {
    const addr = address.parse(req.params.address);
    const now = new Date();

    const [posted, submissions, wins] = await Promise.all([
      db.task.findMany({
        where: { poster: addr },
        orderBy: { id: "desc" },
        include: {
          settlement: { select: { kind: true } },
          createdEvent: { select: { confirmed: true } },
          _count: { select: { submissions: true } },
        },
      }),
      db.submission.findMany({
        where: { worker: addr },
        orderBy: [{ blockNumber: "desc" }, { subId: "desc" }],
        include: {
          event: { select: { confirmed: true } },
          task: {
            select: {
              id: true,
              title: true,
              rewardWei: true,
              deadline: true,
              settlement: { select: { kind: true, winningSubId: true } },
            },
          },
        },
      }),
      db.taskSettlement.findMany({
        where: { kind: "COMPLETED", recipient: addr },
        select: { amountWei: true },
      }),
    ]);

    const totalEarnedWei = wins.reduce((acc, w) => acc + BigInt(w.amountWei), 0n).toString();

    res.json({
      address: addr,
      totalEarnedWei,
      postedTasks: posted.map((t) => ({
        id: t.id,
        title: t.title,
        rewardWei: t.rewardWei,
        deadline: t.deadline,
        status: deriveTaskStatus(t, now),
        submissionCount: t._count.submissions,
        createdTx: t.txHash,
        confirmed: t.createdEvent.confirmed,
      })),
      submissions: submissions.map((s) => ({
        taskId: s.taskId,
        taskTitle: s.task.title,
        subId: s.subId,
        proofUrl: s.proofUrl,
        rewardWei: s.task.rewardWei,
        taskStatus: deriveTaskStatus(s.task, now),
        isWinner: s.task.settlement?.kind === "COMPLETED" && s.task.settlement.winningSubId === s.subId,
        txHash: s.txHash,
        submittedAt: s.submittedAt,
        confirmed: s.event.confirmed,
      })),
    });
  });

  return r;
}
