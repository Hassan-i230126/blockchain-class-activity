import { formatEther } from "ethers";
import { Link } from "react-router";
import { StatusBadge } from "../components/StatusBadge";
import { EXPLORER } from "../config";
import { useAccount } from "../hooks/queries";
import { useWallet } from "../wallet/WalletProvider";

export function MyActivityPage() {
  const { account } = useWallet();
  const { data, isPending, error } = useAccount(account);

  if (!account) return <p className="muted">Connect your MetaMask wallet to view your activity.</p>;
  if (isPending) return <p className="muted">Loading…</p>;
  if (error) return <p className="error">{error.message}</p>;
  if (!data) return null;

  return (
    <section>
      <h1>My Activity</h1>
      <div className="stats-row">
        <div className="card stat-card">
          <span className="muted">Total Earned</span>
          <strong>{formatEther(BigInt(data.totalEarnedWei))} ETH</strong>
        </div>
        <div className="card stat-card">
          <span className="muted">Tasks Posted</span>
          <strong>{data.postedTasks.length}</strong>
        </div>
        <div className="card stat-card">
          <span className="muted">Submissions</span>
          <strong>{data.submissions.length}</strong>
        </div>
      </div>

      <div className="card">
        <h2>Tasks I Posted</h2>
        {data.postedTasks.length === 0 ? (
          <p className="muted" style={{ marginBottom: 0 }}>
            You haven&apos;t posted any tasks yet.
          </p>
        ) : (
          <ul className="list">
            {data.postedTasks.map((t) => (
              <li key={t.id} className="option row">
                <div>
                  <Link to={`/tasks/${t.id}`}>
                    #{t.id} {t.title}
                  </Link>{" "}
                  <StatusBadge status={t.status} />
                  <div className="muted">
                    {formatEther(BigInt(t.rewardWei))} ETH · {t.submissionCount} submissions ·{" "}
                    <a href={`${EXPLORER}/tx/${t.createdTx}`} target="_blank" rel="noreferrer">
                      tx ↗
                    </a>{" "}
                    · {t.confirmed ? "final" : "pending"}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="card">
        <h2>My Submissions</h2>
        {data.submissions.length === 0 ? (
          <p className="muted" style={{ marginBottom: 0 }}>
            You haven&apos;t submitted work to any tasks yet.
          </p>
        ) : (
          <ul className="list">
            {data.submissions.map((s) => (
              <li key={s.txHash} className="option row">
                <div>
                  <Link to={`/tasks/${s.taskId}`}>
                    #{s.taskId} {s.taskTitle}
                  </Link>{" "}
                  {s.isWinner ? <span className="badge badge-completed">won {formatEther(BigInt(s.rewardWei))} ETH</span> : <StatusBadge status={s.taskStatus} />}
                  <div className="muted">
                    Submission #{s.subId}: {s.proofUrl} ·{" "}
                    <a href={`${EXPLORER}/tx/${s.txHash}`} target="_blank" rel="noreferrer">
                      tx ↗
                    </a>{" "}
                    · {s.confirmed ? "final" : "pending"}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
