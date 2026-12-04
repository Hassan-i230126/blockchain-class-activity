// Shapes returned by the API (the frontend imports nothing from here - it has its own typed client).
export type TaskStatus = "open" | "expired" | "completed" | "cancelled";

export function deriveTaskStatus(
  task: { deadline: Date; settlement: { kind: "COMPLETED" | "CANCELLED" } | null },
  now = new Date(),
): TaskStatus {
  if (task.settlement?.kind === "COMPLETED") return "completed";
  if (task.settlement?.kind === "CANCELLED") return "cancelled";
  if (now >= task.deadline) return "expired";
  return "open";
}
