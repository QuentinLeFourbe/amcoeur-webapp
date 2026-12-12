import {
  acquireLock,
  getCache,
  getLockOwner,
  releaseLock,
  setCache,
} from "./redisService.js";

export type SyncFailedAction = "add" | "remove";

export interface SyncFailedItem {
  email: string;
  action: SyncFailedAction;
  reason: string;
}

export interface SyncJob {
  id: string;
  status: "pending" | "processing" | "completed" | "failed";
  total: number;
  processed: number;
  added: number;
  removed: number;
  errors: number;
  failedItems: SyncFailedItem[];
  startedAt: Date;
  updatedAt: Date;
  error?: string;
}

const JOB_PREFIX = "sync_job_";
const JOB_TTL_SECONDS = 3600 * 2; // TTL 2h
const SYNC_LOCK_KEY = "sync_job_active_lock";
const SYNC_LOCK_TTL_SECONDS = 60 * 30; // TTL de sécurité 30 min

export const createSyncJob = async (id: string, total: number): Promise<SyncJob> => {
  const job: SyncJob = {
    id,
    status: "pending",
    total,
    processed: 0,
    added: 0,
    removed: 0,
    errors: 0,
    failedItems: [],
    startedAt: new Date(),
    updatedAt: new Date(),
  };
  await setCache(`${JOB_PREFIX}${id}`, job, JOB_TTL_SECONDS);
  return job;
};

export const updateSyncJob = async (
  id: string,
  updates: Partial<SyncJob>,
): Promise<void> => {
  const job = await getSyncJob(id);
  if (job) {
    const updatedJob: SyncJob = { ...job, ...updates, updatedAt: new Date() };
    await setCache(`${JOB_PREFIX}${id}`, updatedJob, JOB_TTL_SECONDS);
  }
};

export const getSyncJob = async (id: string): Promise<SyncJob | null> => {
  return await getCache<SyncJob>(`${JOB_PREFIX}${id}`);
};

/**
 * Acquiert un verrou empêchant l'exécution simultanée de plusieurs jobs de synchronisation OVH.
 */
export const acquireSyncLock = async (jobId: string): Promise<boolean> => {
  return await acquireLock(SYNC_LOCK_KEY, jobId, SYNC_LOCK_TTL_SECONDS);
};

/**
 * Retourne l'identifiant du job de synchronisation actuellement actif, ou null.
 */
export const getActiveSyncJobId = async (): Promise<string | null> => {
  return await getLockOwner(SYNC_LOCK_KEY);
};

/**
 * Libère le verrou de synchronisation détenu par jobId.
 */
export const releaseSyncLock = async (jobId: string): Promise<void> => {
  await releaseLock(SYNC_LOCK_KEY, jobId);
};
