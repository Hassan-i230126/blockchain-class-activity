import { contractInterface, type RawLog } from "../lib/chain.ts";

export type AppEvent =
  | {
      name: "TaskCreated";
      args: { taskId: number; poster: string; title: string; description: string; reward: string; deadline: number };
    }
  | {
      name: "WorkSubmitted";
      args: { taskId: number; submissionId: number; worker: string; proofUrl: string };
    }
  | {
      name: "TaskApproved";
      args: { taskId: number; submissionId: number; winner: string; reward: string };
    }
  | {
      name: "TaskCancelled";
      args: { taskId: number; poster: string; refundedAmount: string };
    };

export type DecodedLog = AppEvent & {
  id: string; // `${txHash}:${logIndex}`
  blockNumber: number;
  blockHash: string;
  blockTimestamp: number;
  txHash: string;
  logIndex: number;
};

/** Decode one of TaskBounty's four events; returns null for unrecognized logs. */
export function decodeLog(log: RawLog, blockTimestamp: number): DecodedLog | null {
  let parsed;
  try {
    parsed = contractInterface.parseLog({ topics: log.topics, data: log.data });
  } catch {
    return null;
  }
  if (!parsed) return null;

  const base = {
    id: `${log.transactionHash.toLowerCase()}:${log.logIndex}`,
    blockNumber: log.blockNumber,
    blockHash: log.blockHash.toLowerCase(),
    blockTimestamp,
    txHash: log.transactionHash.toLowerCase(),
    logIndex: log.logIndex,
  };
  const a = parsed.args;
  switch (parsed.name) {
    case "TaskCreated":
      return {
        ...base,
        name: "TaskCreated",
        args: {
          taskId: Number(a.taskId),
          poster: String(a.poster).toLowerCase(),
          title: String(a.title),
          description: String(a.description),
          reward: a.reward.toString(),
          deadline: Number(a.deadline),
        },
      };
    case "WorkSubmitted":
      return {
        ...base,
        name: "WorkSubmitted",
        args: {
          taskId: Number(a.taskId),
          submissionId: Number(a.submissionId),
          worker: String(a.worker).toLowerCase(),
          proofUrl: String(a.proofUrl),
        },
      };
    case "TaskApproved":
      return {
        ...base,
        name: "TaskApproved",
        args: {
          taskId: Number(a.taskId),
          submissionId: Number(a.submissionId),
          winner: String(a.winner).toLowerCase(),
          reward: a.reward.toString(),
        },
      };
    case "TaskCancelled":
      return {
        ...base,
        name: "TaskCancelled",
        args: {
          taskId: Number(a.taskId),
          poster: String(a.poster).toLowerCase(),
          refundedAmount: a.refundedAmount.toString(),
        },
      };
    default:
      return null;
  }
}
