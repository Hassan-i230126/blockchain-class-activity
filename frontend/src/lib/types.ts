// Types of the backend API responses (keep in sync with backend/src/api).
export type TaskStatus = "open" | "expired" | "completed" | "cancelled";

export interface Page<T> {
  page: number;
  pageSize: number;
  total: number;
  items: T[];
}

export interface TaskSummary {
  id: number;
  poster: string;
  title: string;
  description: string;
  rewardWei: string;
  deadline: string;
  status: TaskStatus;
  winner: string | null;
  submissionCount: number;
  createdAt: string;
  createdTx: string;
  confirmed: boolean;
}

export interface SubmissionItem {
  subId: number;
  worker: string;
  proofUrl: string;
  blockNumber: number;
  txHash: string;
  submittedAt: string;
  confirmed: boolean;
  isWinner: boolean;
}

export interface TaskSettlement {
  kind: "COMPLETED" | "CANCELLED";
  recipient: string;
  winningSubId: number | null;
  amountWei: string;
  txHash: string;
  blockNumber: number;
  settledAt: string;
  confirmed: boolean;
}

export interface TaskDetail {
  id: number;
  poster: string;
  title: string;
  description: string;
  rewardWei: string;
  deadline: string;
  status: TaskStatus;
  createdAt: string;
  createdTx: string;
  blockNumber: number;
  confirmed: boolean;
  submissionCount: number;
  pendingActions: number;
  settlement: TaskSettlement | null;
  submissions: SubmissionItem[];
}

export interface AccountActivity {
  address: string;
  totalEarnedWei: string;
  postedTasks: {
    id: number;
    title: string;
    rewardWei: string;
    deadline: string;
    status: TaskStatus;
    submissionCount: number;
    createdTx: string;
    confirmed: boolean;
  }[];
  submissions: {
    taskId: number;
    taskTitle: string;
    subId: number;
    proofUrl: string;
    rewardWei: string;
    taskStatus: TaskStatus;
    isWinner: boolean;
    txHash: string;
    submittedAt: string;
    confirmed: boolean;
  }[];
}

export interface Stats {
  tasks: number;
  openTasks: number;
  completedTasks: number;
  submissions: number;
  totalRewardWei: string;
  paidOutWei: string;
  sync: { lastConfirmedBlock: number; chainHead: number | null; lagBlocks: number | null; webhookEnabled: boolean };
}
