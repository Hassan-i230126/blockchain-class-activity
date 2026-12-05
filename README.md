# TaskBounty DApp

**TaskBounty** is a full-stack decentralized bounty board built with Hardhat, Express, PostgreSQL (Prisma), and React in 100% TypeScript. Anyone can post a task with a locked ETH reward and a deadline, contributors can submit proof of work before the deadline, and the task poster approves a winning submission to release the ETH bounty directly on-chain—or cancels and reclaims the ETH after the deadline passes without an approved winner.

## Team

| Name | Roll no | Main part (contract / backend / frontend) |
|---|---|---|
| Hassan Ali Waqar | 23i-0126 | Smart contract, backend indexer & API, React frontend |
| Syed Ali Haider Naqvi | 23i-0122 | Smart contract, backend indexer & API, MetaMask |

## Architecture

```mermaid
flowchart LR
    U([User]) --> FE["React frontend<br/>(Vite, TanStack Query)"]
    FE -- "HTTP (reads)" --> BE["Express API"]
    BE <--> DB[("PostgreSQL<br/>(Prisma)")]
    FE -- "MetaMask signs (writes)" --> SC["TaskBounty contract<br/>(Ethereum Sepolia)"]
    SC -- "Events" --> AL["Alchemy Custom Webhook"]
    AL -- "POST /webhooks/alchemy" --> BE
    BE -- "eth_getLogs (reconciler)" --> SC
```

1. **Writes (on-chain):** Users connect MetaMask and sign transactions directly against `TaskBounty` (`createTask`, `submitWork`, `approveSubmission`, `cancelAndRefund`). Neither the backend nor the frontend ever holds user private keys.
2. **Event indexing:** Every state change emits an event (`TaskCreated`, `WorkSubmitted`, `TaskApproved`, `TaskCancelled`). The Express backend supports real-time Alchemy Custom Webhooks (verified with HMAC-SHA256) and confirms/backfills events with a reorg-safe block reconciler (`eth_getLogs`), storing read-models in PostgreSQL with `ON DELETE CASCADE` to `ChainEvent`. *(Running locally with reconciler-only indexing when ngrok/webhooks are not enabled; the reconciler automatically backfills and confirms all Sepolia events every 15 seconds.)*
3. **Reads (off-chain):** The React frontend queries the Express REST API for fast filtering, task details, submissions, and per-account activity.

## Smart Contract

- **Contract:** [`contracts/contracts/TaskBounty.sol`](contracts/contracts/TaskBounty.sol)
- **Sepolia Address:** [`0x6A351Aa4dc96f3a51834Ed83849f650C12a453b2`](https://sepolia.etherscan.io/address/0x6A351Aa4dc96f3a51834Ed83849f650C12a453b2) (deployed at block `12268143`)

### Functions & Access Control
| Function | Who can call | Description |
|---|---|---|
| `createTask(title, description, deadline)` | Anyone (`payable`) | Locks `msg.value` ETH in escrow and creates an open task with a future deadline. |
| `submitWork(taskId, proofUrl)` | Anyone except the task poster | Submits proof of work before the deadline (one submission per worker per task). |
| `approveSubmission(taskId, submissionId)` | Task poster only | Marks the task completed and sends the escrowed ETH to the winning worker (Checks → Effects → Interactions). |
| `cancelAndRefund(taskId)` | Task poster only | Cancels an open task after `deadline` passes and refunds the escrowed ETH to the poster. |

### Events
- `TaskCreated(uint256 indexed taskId, address indexed poster, string title, string description, uint256 reward, uint64 deadline)`
- `WorkSubmitted(uint256 indexed taskId, uint256 indexed submissionId, address indexed worker, string proofUrl)`
- `TaskApproved(uint256 indexed taskId, uint256 indexed submissionId, address indexed winner, uint256 reward)`
- `TaskCancelled(uint256 indexed taskId, address indexed poster, uint256 refundedAmount)`

### Custom Errors
`InvalidTitle`, `InvalidDescription`, `ZeroReward`, `InvalidDeadline`, `TaskNotFound`, `TaskNotOpen`, `DeadlinePassed`, `DeadlineNotReached`, `PosterCannotSubmit`, `InvalidSubmission`, `AlreadySubmitted`, `SubmissionNotFound`, `NotTaskPoster`, `TransferFailed`.

## API

| Method & path | Returns |
|---|---|
| `GET /health` | `{ ok: true }` liveness probe |
| `GET /ready` | Database and RPC readiness check |
| `GET /api/stats` | Task counts, submissions, total/paid ETH rewards, and indexer sync lag |
| `GET /api/tasks?status=open\|expired\|completed\|cancelled&page&pageSize` | Paginated list of tasks filtered by derived status |
| `GET /api/tasks/:id` | Task details, settlement info, and submissions with confirmation status |
| `GET /api/tasks/:id/submissions?page&pageSize` | Paginated submissions for a task |
| `GET /api/accounts/:address` | Total ETH earned, tasks posted, and submissions made by an address |
| `POST /webhooks/alchemy` | Alchemy Custom Webhook receiver (HMAC-SHA256 verified) |

## Run It Locally

1. Install dependencies:
   ```bash
   npm install
   ```
2. Start the local Hardhat blockchain (Terminal 1):
   ```bash
   npm run chain
   ```
3. Deploy and export the contract ABI & address (Terminal 2):
   ```bash
   npm run deploy:local
   npm run export:local
   ```
4. Configure `backend/.env` (copy from `backend/.env.example`) with your PostgreSQL `DATABASE_URL`, `RPC_URL="http://127.0.0.1:8545"`, `CONFIRMATIONS=0`, and `LOG_CHUNK_BLOCKS=1000`, then run migrations and start the backend:
   ```bash
   npm run db:migrate
   npm run backend
   ```
5. Start the frontend (Terminal 3):
   ```bash
   npm run frontend
   ```
6. Open `http://localhost:5173`, connect MetaMask, and run the test suite anytime with:
   ```bash
   npm test
   npm run typecheck
   npm run build
   ```

## Deploy to Sepolia

1. Set your Alchemy RPC URL and practice wallet private key in Hardhat's encrypted keystore:
   ```bash
   cd contracts
   npx hardhat keystore set SEPOLIA_RPC_URL
   npx hardhat keystore set SEPOLIA_PRIVATE_KEY
   cd ..
   ```
2. Deploy to Sepolia and export the contract metadata:
   ```bash
   npm run deploy:sepolia
   npm run export
   ```
3. Update `backend/.env` with your Alchemy `RPC_URL`, `CONFIRMATIONS=6`, `LOG_CHUNK_BLOCKS=10`, and your `DATABASE_URL`, then run `npm run db:migrate` and `npm run backend`.
4. Create an Alchemy Custom Webhook using the GraphQL query printed by `npm run webhook:query` (pointing to your `ngrok` or hosted backend `/webhooks/alchemy`), and set `ALCHEMY_WEBHOOK_SIGNING_KEY` in `backend/.env`.

## Screenshots

- `[Add 3–4 screenshots here: Tasks board, Post Task form, Task Detail with pending -> final transaction, My Activity]`

## Demo Video

- `[Add your 3–5 minute demo video link here]`

## What I Learned / What Was Hard

- Designing an event-sourced DApp where the smart contract only holds minimal escrow state while PostgreSQL projections (`Task`, `Submission`, `TaskSettlement`) stay reorg-safe via `ON DELETE CASCADE` to `ChainEvent`.
- Handling `uint256` wei amounts safely as strings in PostgreSQL and converting with `BigInt` / `formatEther` instead of JavaScript `Number`.
- Implementing Checks → Effects → Interactions in `approveSubmission` and `cancelAndRefund` to prevent reentrancy vulnerabilities.
