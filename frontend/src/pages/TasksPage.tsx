import { formatEther } from "ethers";
import { useState } from "react";
import { Link } from "react-router";
import { short } from "../components/ConnectButton";
import { StatusBadge } from "../components/StatusBadge";
import { useStats, useTasks } from "../hooks/queries";
import type { TaskStatus } from "../lib/types";

const FILTERS: (TaskStatus | undefined)[] = [undefined, "open", "expired", "completed", "cancelled"];

export function TasksPage() {
  const [status, setStatus] = useState<TaskStatus>();
  const { data, isPending, error } = useTasks(status);
  const { data: stats } = useStats();

  return (
    <section>
      <div className="row">
        <div>
          <h1>Task Bounties</h1>
          <p className="muted">Post tasks with ETH rewards and deadlines. Submit proof of work to earn bounties.</p>
        </div>
        <Link to="/tasks/new" className="button">
          + Post Task
        </Link>
      </div>

      {stats && (
        <div className="stats-row">
          <div className="card stat-card">
            <span className="muted">Open bounties</span>
            <strong>{stats.openTasks}</strong>
          </div>
          <div className="card stat-card">
            <span className="muted">Completed</span>
            <strong>{stats.completedTasks}</strong>
          </div>
          <div className="card stat-card">
            <span className="muted">Total rewards</span>
            <strong>{formatEther(BigInt(stats.totalRewardWei))} ETH</strong>
          </div>
          <div className="card stat-card">
            <span className="muted">Paid out</span>
            <strong>{formatEther(BigInt(stats.paidOutWei))} ETH</strong>
          </div>
        </div>
      )}

      <div className="row" style={{ marginBottom: 14 }}>
        <div className="filters">
          {FILTERS.map((f) => (
            <button key={f ?? "all"} className={f === status ? "chip active" : "chip"} onClick={() => setStatus(f)}>
              {f ?? "all"}
            </button>
          ))}
        </div>
      </div>

      {isPending && <p className="muted">Loading…</p>}
      {error && <p className="error">{error.message}</p>}
      {data?.items.length === 0 && (
        <div className="card">
          <p className="muted">No tasks match this filter yet. Be the first to post a task!</p>
        </div>
      )}
      <div className="cards">
        {data?.items.map((t) => (
          <Link key={t.id} to={`/tasks/${t.id}`} className="card task-card">
            <div className="row">
              <h3>
                #{t.id} {t.title}
              </h3>
              <StatusBadge status={t.status} />
            </div>
            <p className="muted clamp">{t.description}</p>
            <div className="row" style={{ marginTop: 10 }}>
              <span className="reward-pill">{formatEther(BigInt(t.rewardWei))} ETH</span>
              <span className="muted">
                {t.submissionCount} {t.submissionCount === 1 ? "submission" : "submissions"}
              </span>
            </div>
            <p className="muted" style={{ marginBottom: 0 }}>
              by {short(t.poster)} · due {new Date(t.deadline).toLocaleString()} {!t.confirmed && "· ⏳ pending"}
            </p>
          </Link>
        ))}
      </div>
    </section>
  );
}
