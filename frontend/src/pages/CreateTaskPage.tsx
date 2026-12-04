import { parseEther } from "ethers";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { TxStatus } from "../components/TxStatus";
import { useTransaction } from "../hooks/useTransaction";
import { appContract } from "../lib/contract";
import { useWallet } from "../wallet/WalletProvider";

const PRESETS = [
  { label: "10 min (demo)", hours: 1 / 6 },
  { label: "1 hour", hours: 1 },
  { label: "24 hours", hours: 24 },
  { label: "7 days", hours: 168 },
];

export function CreateTaskPage() {
  const { account, chainOk, getSigner } = useWallet();
  const tx = useTransaction();
  const navigate = useNavigate();

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [reward, setReward] = useState("0.005");
  const [hours, setHours] = useState(24);
  const [formError, setFormError] = useState<string>();

  const busy = tx.state.kind === "wallet" || tx.state.kind === "pending";

  async function submit(e: FormEvent) {
    e.preventDefault();
    setFormError(undefined);
    let valueWei: bigint;
    try {
      valueWei = parseEther(reward);
      if (valueWei <= 0n) throw new Error("zero");
    } catch {
      setFormError("Enter a valid ETH reward greater than 0.");
      return;
    }
    const deadline = Math.floor(Date.now() / 1000) + Math.max(60, Math.round(hours * 3600));
    const ok = await tx.run(async () =>
      appContract(await getSigner()).getFunction("createTask")(title.trim(), description.trim(), deadline, { value: valueWei }),
    );
    if (ok) setTimeout(() => navigate("/"), 1500);
  }

  return (
    <section className="card narrow">
      <h1>Post a new task bounty</h1>
      <p className="muted">Your ETH reward is locked in the smart contract escrow until you approve a submission or claim a refund after the deadline.</p>
      <form onSubmit={(e) => void submit(e)}>
        <label>
          Title (max 120 chars)
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="e.g. Fix navbar CSS bug" required />
        </label>
        <label>
          Description (max 1000 chars)
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={1000}
            rows={4}
            placeholder="Describe deliverables and acceptance criteria..."
            required
          />
        </label>
        <label>
          Bounty reward (ETH)
          <input value={reward} onChange={(e) => setReward(e.target.value)} placeholder="0.005" required />
        </label>
        <div>
          <span className="muted">Deadline duration (hours)</span>
          <div className="filters" style={{ marginTop: 6, marginBottom: 8 }}>
            {PRESETS.map((p) => (
              <button type="button" key={p.label} className="chip" onClick={() => setHours(p.hours)}>
                {p.label}
              </button>
            ))}
          </div>
          <input type="number" min={0.02} step={0.05} value={hours} onChange={(e) => setHours(Number(e.target.value))} required />
        </div>
        {formError && <p className="error">{formError}</p>}
        <button type="submit" disabled={!account || !chainOk || busy}>
          Lock {reward || "0"} ETH &amp; Post Task
        </button>
        {!account && <p className="muted">Connect your MetaMask wallet to post a task.</p>}
      </form>
      <TxStatus state={tx.state} />
    </section>
  );
}
