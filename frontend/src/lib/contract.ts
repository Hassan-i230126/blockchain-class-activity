import { Contract, Interface, type Signer } from "ethers";
import { CONTRACT_ABI, CONTRACT_ADDRESS } from "../generated/contract";

export const contractInterface = new Interface(CONTRACT_ABI);
export const isContractConfigured = !/^0x0{40}$/.test(CONTRACT_ADDRESS);

export function appContract(signer: Signer) {
  return new Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);
}

const FRIENDLY: Record<string, string> = {
  InvalidTitle: "Title must be 1–120 characters.",
  InvalidDescription: "Description must be 1–1000 characters.",
  ZeroReward: "Reward must be greater than 0 ETH.",
  InvalidDeadline: "Deadline must be in the future.",
  TaskNotFound: "This task does not exist.",
  TaskNotOpen: "This task is no longer open.",
  DeadlinePassed: "The submission deadline for this task has passed.",
  DeadlineNotReached: "You can only cancel and refund after the deadline has passed.",
  PosterCannotSubmit: "You cannot submit work to your own task.",
  InvalidSubmission: "Provide a proof URL or summary (1–300 characters).",
  AlreadySubmitted: "You have already submitted work for this task.",
  SubmissionNotFound: "That submission does not exist.",
  NotTaskPoster: "Only the task poster can perform this action.",
  TransferFailed: "ETH transfer failed.",
};

/** Turn wallet / RPC / contract errors into a sentence a user understands. */
export function explainError(err: unknown): string {
  const e = err as { code?: string | number; data?: string; info?: { error?: { data?: string; code?: number } }; shortMessage?: string; message?: string };
  if (e.code === "ACTION_REJECTED" || e.code === 4001 || e.info?.error?.code === 4001) return "You rejected the request in your wallet.";
  if (e.code === "INSUFFICIENT_FUNDS") return "Not enough SepoliaETH to fund the reward and gas. Get some from a faucet.";
  const data = e.data ?? e.info?.error?.data;
  if (typeof data === "string" && data.startsWith("0x") && data.length >= 10) {
    try {
      const parsed = contractInterface.parseError(data);
      if (parsed) return FRIENDLY[parsed.name] ?? `Contract rejected the transaction: ${parsed.name}`;
    } catch {
      /* not one of our errors */
    }
  }
  return e.shortMessage ?? e.message ?? "Something went wrong.";
}
