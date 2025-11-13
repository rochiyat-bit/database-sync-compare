import { Queue, QueueOptions } from 'bullmq';
import { createBullMQConnection } from './redis';
import { logger } from './logger';

const connection = createBullMQConnection();

const queueOptions: QueueOptions = {
  connection,
  defaultJobOptions: {
    attempts: parseInt(process.env.JOB_MAX_RETRIES || '3'),
    backoff: {
      type: 'exponential',
      delay: 2000,
    },
    removeOnComplete: {
      age: 86400, // Keep completed jobs for 24 hours
      count: 1000,
    },
    removeOnFail: {
      age: 604800, // Keep failed jobs for 7 days
    },
  },
};

// ============================================================================
// QUEUES
// ============================================================================

export const comparisonQueue = new Queue('comparison', queueOptions);
export const syncQueue = new Queue('sync', queueOptions);
export const scheduledQueue = new Queue('scheduled', queueOptions);

// ============================================================================
// QUEUE EVENT HANDLERS
// ============================================================================

comparisonQueue.on('error', (error) => {
  logger.error('Comparison queue error:', error);
});

syncQueue.on('error', (error) => {
  logger.error('Sync queue error:', error);
});

scheduledQueue.on('error', (error) => {
  logger.error('Scheduled queue error:', error);
});

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

export async function addComparisonJob(jobData: any, jobId?: string) {
  return comparisonQueue.add('compare', jobData, {
    jobId,
    priority: 1,
  });
}

export async function addSyncJob(jobData: any, jobId?: string) {
  return syncQueue.add('sync', jobData, {
    jobId,
    priority: 2,
  });
}

export async function addScheduledJob(jobData: any, cronExpression: string, jobId?: string) {
  return scheduledQueue.add('scheduled-comparison', jobData, {
    jobId,
    repeat: {
      pattern: cronExpression,
    },
  });
}

export async function removeScheduledJob(jobId: string) {
  const job = await scheduledQueue.getJob(jobId);
  if (job) {
    await job.remove();
  }
}

export async function pauseQueue(queueName: 'comparison' | 'sync' | 'scheduled') {
  const queue = queueName === 'comparison' ? comparisonQueue : queueName === 'sync' ? syncQueue : scheduledQueue;
  await queue.pause();
  logger.info(`Queue ${queueName} paused`);
}

export async function resumeQueue(queueName: 'comparison' | 'sync' | 'scheduled') {
  const queue = queueName === 'comparison' ? comparisonQueue : queueName === 'sync' ? syncQueue : scheduledQueue;
  await queue.resume();
  logger.info(`Queue ${queueName} resumed`);
}

export async function getQueueStats(queueName: 'comparison' | 'sync' | 'scheduled') {
  const queue = queueName === 'comparison' ? comparisonQueue : queueName === 'sync' ? syncQueue : scheduledQueue;

  const [waiting, active, completed, failed, delayed, paused] = await Promise.all([
    queue.getWaitingCount(),
    queue.getActiveCount(),
    queue.getCompletedCount(),
    queue.getFailedCount(),
    queue.getDelayedCount(),
    queue.isPaused(),
  ]);

  return {
    waiting,
    active,
    completed,
    failed,
    delayed,
    paused,
  };
}

export async function closeQueues() {
  await Promise.all([comparisonQueue.close(), syncQueue.close(), scheduledQueue.close()]);
  logger.info('All queues closed');
}
