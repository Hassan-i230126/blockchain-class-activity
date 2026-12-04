import { formatEther } from "ethers";
import { useState, type FormEvent } from "react";
import { useParams } from "react-router";
import { short } from "../components/ConnectButton";
import { StatusBadge } from "../components/StatusBadge";
import { TxStatus } from "../components/TxStatus";
import { EXPLORER } from "../config";
import { useTask } from "../hooks/queries";
import { useTransaction } from "../hooks/useTransaction";
import { appContract } from "../lib/contract";
import { useWallet } from "../wallet/WalletProvider";

function isHttpUrl(value: string) {
  return /^https?:\/\//i.test(value);
}

export function TaskPage() {
  const id = Number(useParams().id);
  const { account, chainOk, getSigner } = useWallet();
  const { data: task, isPending, error } = useTask(id);
  const tx = useTransaction();
  const [proofUrl, setProofUrl] = useState("");

  if (isPending) return <p className="muted">Loading…</p>;
  if (error || !task) return <p className="error">{error?.message ?? "Task not found"}</p>;

  const normalizedAccount = account?.toLowerCase();
  const isPoster = !!normalizedAccount && normalizedAccount === task.poster;
  const alreadySubmitted = !!normalizedAccount && task.submissions.some((s) => s.worker === normalizedAccount);
  const busy = tx.state.kind === "wallet" || tx.state.kind === "pending";

  const submitWork = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await tx.run(async () => appContract(await getSigner()).getFunction("submitWork")(id, proofUrl.trim()));
    if (ok) setProofUrl("");
  };

  const approve = (subId: number) =>
    tx.run(async () => appContract(await getSigner()).getFunction("approveSubmission")(id, subId));

  const cancelAndRefund = () =>
    tx.run(async () => appContract(await getSigner()).getFunction("cancelAndRefund")(id));

  return (
    <section>
      <div className="row">
        <div>
          <h1>
            #{task.id} {task.title}
          </h1>
          <p className="muted">
            Posted by <code>{short(task.poster)}</code> {isPoster && <span className="badge badge-open">you</span>} · deadline{" "}
            {new Date(task.deadline).toLocaleString()} ·{" "}
            <a href={`${EXPLORER}/tx/${task.createdTx}`} target="_blank" rel="noreferrer">
              tx {short(task.createdTx)} ↗
            </a>{" "}
            · {task.confirmed ? "✔ final" : "⏳ pending"}
          </p>
        </div>
        <div className="row">
          <span className="reward-pill">{formatEther(BigInt(task.rewardWei))} ETH</span>
          <StatusBadge status={task.status} />
        </div>
      </div>

      <div className="card">
        <h2>Task Description</h2>
        <p style={{ whiteSpace: "pre-wrap", marginBottom: 0 }}>{task.description}</p>
      </div>

      {task.settlement && (
        <div className={`card ${task.settlement.kind === "COMPLETED" ? "settlement-ok" : "settlement-cancelled"}`}>
          <h2>{task.settlement.kind === "COMPLETED" ? "🏆 Bounty Paid" : "↩️ Bounty Cancelled & Refunded"}</h2>
          <p style={{ marginBottom: 0 }}>
            {formatEther(BigInt(task.settlement.amountWei))} ETH sent to <code>{short(task.settlement.recipient)}</code>
            {task.settlement.winningSubId ? ` (Submission #${task.settlement.winningSubId})` : ""} ·{" "}
            <a href={`${EXPLORER}/tx/${task.settlement.txHash}`} target="_blank" rel="noreferrer">
              tx {short(task.settlement.txHash)} ↗
            </a>{" "}
            · {task.settlement.confirmed ? "✔ final" : "⏳ pending"}
          </p>
        </div>
      )}

      {task.status === "open" && !isPoster && (
        <div className="card">
          <h2>Submit Proof of Work</h2>
          {alreadySubmitted ? (
            <p className="ok" style={{ marginBottom: 0 }}>
              You have already submitted work for this task. Wait for the poster to review submissions.
            </p>
          ) : (
            <form onSubmit={(e) => void submitWork(e)}>
              <label>
                Proof link or summary (max 300 chars)
                <input
                  value={proofUrl}
                  onChange={(e) => setProofUrl(e.target.value)}
                  maxLength={300}
                  placeholder="https://github.com/your-org/repo/pull/12"
                  required
                />
              </label>
              <div>
                <button type="submit" disabled={!account || !chainOk || busy}>
                  Submit Work
                </button>
              </div>
              {!account && <p className="muted">Connect MetaMask to submit work.</p>}
            </form>
          )}
        </div>
      )}

      {task.status === "expired" && isPoster && (
        <div className="card">
          <h2>Deadline Passed — Claim Refund</h2>
          <p className="muted">
            No submission was approved before the deadline. As the task poster, you can cancel this task and reclaim your{" "}
            {formatEther(BigInt(task.rewardWei))} ETH.
          </p>
          <button className="warn" disabled={!account || !chainOk || busy} onClick={() => void cancelAndRefund()}>
            Cancel &amp; Refund {formatEther(BigInt(task.rewardWei))} ETH
          </button>
        </div>
      )}

      <TxStatus state={tx.state} />

      <div className="card" style={{ marginTop: 16 }}>
        <div className="row">
          <h2>
            Submissions ({task.submissionCount}){" "}
            {task.pendingActions > 0 && <span className="muted">({task.pendingActions} awaiting confirmation)</span>}
          </h2>
        </div>
        {task.submissions.length === 0 ? (
          <p className="muted" style={{ marginBottom: 0 }}>
            No submissions yet.
          </p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Worker</th>
                <th>Proof</th>
                <th>Status</th>
                {isPoster && (task.status === "open" || task.status === "expired") && <th>Action</th>}
              </tr>
            </thead>
            <tbody>
              {task.submissions.map((s) => (
                <tr key={s.txHash} className={s.isWinner ? "winner-row" : undefined}>
                  <td>#{s.subId}</td>
                  <td>
                    <code>{short(s.worker)}</code>
                  </td>
                  <td>
                    {isHttpUrl(s.proofUrl) ? (
                      <a href={s.proofUrl} target="_blank" rel="noreferrer">
                        {s.proofUrl} ↗
                      </a>
                    ) : (
                      s.proofUrl
                    )}
                  </td>
                  <td>
                    {s.isWinner && <span className="badge badge-completed">winner</span>}{" "}
                    <a href={`${EXPLORER}/tx/${s.txHash}`} target="_blank" rel="noreferrer">
                      {s.confirmed ? "✔ final" : "⏳ pending"}
                    </a>
                  </td>
                  {isPoster && (task.status === "open" || task.status === "expired") && (
                    <td>
                      <button disabled={!chainOk || busy} onClick={() => void approve(s.subId)}>
                        Approve &amp; Pay
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
