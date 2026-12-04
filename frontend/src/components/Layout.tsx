import { formatEther } from "ethers";
import { NavLink, Outlet } from "react-router";
import { useStats } from "../hooks/queries";
import { useWallet } from "../wallet/WalletProvider";
import { ConnectButton } from "./ConnectButton";

export function Layout() {
  const { account, error } = useWallet();
  const { data: stats } = useStats();
  return (
    <div className="app">
      <header>
        <NavLink to="/" className="brand">
          🎯 TaskBounty
        </NavLink>
        <nav>
          <NavLink to="/">Tasks</NavLink>
          <NavLink to="/tasks/new">Post Task</NavLink>
          {account && <NavLink to="/me">My Activity</NavLink>}
        </nav>
        <ConnectButton />
      </header>
      {error && <p className="error banner">{error}</p>}
      <main>
        <Outlet />
      </main>
      <footer className="muted">
        {stats
          ? `${stats.tasks} tasks (${stats.openTasks} open · ${stats.completedTasks} completed) · ${stats.submissions} submissions · ${formatEther(BigInt(stats.paidOutWei))} ETH paid · block ${stats.sync.lastConfirmedBlock}${stats.sync.lagBlocks !== null ? ` (${stats.sync.lagBlocks} behind)` : ""}`
          : "connecting to backend…"}
      </footer>
    </div>
  );
}
