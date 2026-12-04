// Server state via TanStack Query: caching, background refetch, faster polling while events are pending.
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import type { TaskStatus } from "../lib/types";

export const keys = {
  tasks: (status?: TaskStatus) => ["tasks", status ?? "all"] as const,
  task: (id: number) => ["task", id] as const,
  submissions: (id: number) => ["submissions", id] as const,
  account: (address?: string) => ["account", address] as const,
  stats: ["stats"] as const,
};

export const useTasks = (status?: TaskStatus) =>
  useQuery({ queryKey: keys.tasks(status), queryFn: ({ signal }) => api.tasks(status, 1, signal), refetchInterval: 10_000 });

export const useTask = (id: number) =>
  useQuery({
    queryKey: keys.task(id),
    queryFn: ({ signal }) => api.task(id, signal),
    refetchInterval: (q) => (q.state.data?.pendingActions || q.state.data?.status === "open" ? 5_000 : 30_000),
  });

export const useSubmissions = (id: number) =>
  useQuery({ queryKey: keys.submissions(id), queryFn: ({ signal }) => api.submissions(id, 1, signal), refetchInterval: 10_000 });

export const useAccount = (address?: string) =>
  useQuery({ queryKey: keys.account(address), queryFn: ({ signal }) => api.account(address!, signal), enabled: !!address, refetchInterval: 10_000 });

export const useStats = () => useQuery({ queryKey: keys.stats, queryFn: ({ signal }) => api.stats(signal), refetchInterval: 10_000 });
