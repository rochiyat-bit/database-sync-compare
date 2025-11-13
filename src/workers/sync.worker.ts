import { Worker, Job } from 'bullmq';
import { createBullMQConnection } from '@/lib/redis';
import { logger } from '@/lib/logger';
import syncExecutor from '@/services/SyncExecutor';
import SyncOperation from '@/models/SyncOperation';
import { SyncOptions, SyncScript } from '@/types';

interface SyncJobData {
  operationId: string;
  connectionId: string;
  scripts: SyncScript[];
  options: SyncOptions;
}

const connection = createBullMQConnection();

const worker = new Worker(
  'sync',
  async (job: Job<SyncJobData>) => {
    const { operationId, connectionId, scripts, options } = job.data;

    logger.info(`Processing sync job: ${operationId}`);

    try {
      // Update operation status
      await SyncOperation.update(
        {
          executionStatus: 'running',
        },
        { where: { id: operationId } }
      );

      await job.updateProgress(10);

      // Execute sync
      const result = await syncExecutor.executeSync(connectionId, scripts, options);

      await job.updateProgress(90);

      // Update operation with results
      await SyncOperation.update(
        {
          executed: !options.dryRun,
          executionStatus: result.success ? 'completed' : 'failed',
          executionError: result.errors ? JSON.stringify(result.errors) : null,
          executedAt: new Date(),
          rowsAffected: result.rowsAffected,
        },
        { where: { id: operationId } }
      );

      await job.updateProgress(100);

      logger.info(`Sync job completed: ${operationId}`);

      return { success: true, operationId, result };
    } catch (error) {
      logger.error(`Sync job failed: ${operationId}`, error);

      await SyncOperation.update(
        {
          executionStatus: 'failed',
          executionError: error instanceof Error ? error.message : 'Unknown error',
          executedAt: new Date(),
        },
        { where: { id: operationId } }
      );

      throw error;
    }
  },
  {
    connection,
    concurrency: parseInt(process.env.JOB_CONCURRENCY || '5'),
    limiter: {
      max: 5,
      duration: 1000,
    },
  }
);

worker.on('completed', (job) => {
  logger.info(`Sync job ${job.id} completed`);
});

worker.on('failed', (job, err) => {
  logger.error(`Sync job ${job?.id} failed:`, err);
});

worker.on('error', (error) => {
  logger.error('Sync worker error:', error);
});

export default worker;
