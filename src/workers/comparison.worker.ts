import { Worker, Job } from 'bullmq';
import { createBullMQConnection } from '@/lib/redis';
import { logger } from '@/lib/logger';
import schemaComparator from '@/services/SchemaComparator';
import dataComparator from '@/services/DataComparator';
import ComparisonJob from '@/models/ComparisonJob';
import ComparisonResult from '@/models/ComparisonResult';
import { ComparisonOptions } from '@/types';

interface ComparisonJobData {
  jobId: string;
  sourceConnectionId: string;
  targetConnectionId: string;
  comparisonType: 'schema' | 'data' | 'both';
  config: ComparisonOptions;
}

const connection = createBullMQConnection();

const worker = new Worker(
  'comparison',
  async (job: Job<ComparisonJobData>) => {
    const { jobId, sourceConnectionId, targetConnectionId, comparisonType, config } = job.data;

    logger.info(`Processing comparison job: ${jobId}`);

    try {
      // Update job status
      await ComparisonJob.update(
        {
          status: 'active',
          startedAt: new Date(),
          progress: 0,
        },
        { where: { id: jobId } }
      );

      // Schema comparison
      if (comparisonType === 'schema' || comparisonType === 'both') {
        await job.updateProgress(10);

        logger.info('Extracting source schema...');
        const sourceSchema = await schemaComparator.extractSchema(sourceConnectionId);
        await job.updateProgress(30);

        logger.info('Extracting target schema...');
        const targetSchema = await schemaComparator.extractSchema(targetConnectionId);
        await job.updateProgress(50);

        logger.info('Comparing schemas...');
        const schemaDiff = await schemaComparator.compareSchemas(sourceSchema, targetSchema);
        await job.updateProgress(70);

        // Save results
        logger.info('Saving comparison results...');
        const results = [];

        // Save table differences
        for (const tableDiff of schemaDiff.tables) {
          if (tableDiff.type !== 'identical') {
            results.push({
              jobId,
              objectType: 'table' as const,
              objectName: tableDiff.name,
              differenceType: tableDiff.type,
              differences: {
                columnDifferences: tableDiff.columnDifferences,
                constraintDifferences: tableDiff.constraintDifferences,
                indexDifferences: tableDiff.indexDifferences,
                triggerDifferences: tableDiff.triggerDifferences,
              },
            });
          }
        }

        // Save view differences
        for (const viewDiff of schemaDiff.views) {
          if (viewDiff.type !== 'identical') {
            results.push({
              jobId,
              objectType: viewDiff.objectType,
              objectName: viewDiff.name,
              differenceType: viewDiff.type,
              differences: {
                sourceValue: viewDiff.sourceValue,
                targetValue: viewDiff.targetValue,
              },
            });
          }
        }

        // Save function differences
        for (const funcDiff of schemaDiff.functions) {
          if (funcDiff.type !== 'identical') {
            results.push({
              jobId,
              objectType: funcDiff.objectType,
              objectName: funcDiff.name,
              differenceType: funcDiff.type,
              differences: {
                sourceValue: funcDiff.sourceValue,
                targetValue: funcDiff.targetValue,
              },
            });
          }
        }

        // Save sequence differences
        for (const seqDiff of schemaDiff.sequences) {
          if (seqDiff.type !== 'identical') {
            results.push({
              jobId,
              objectType: seqDiff.objectType,
              objectName: seqDiff.name,
              differenceType: seqDiff.type,
              differences: {
                sourceValue: seqDiff.sourceValue,
                targetValue: seqDiff.targetValue,
              },
            });
          }
        }

        await ComparisonResult.bulkCreate(results);
        logger.info(`Saved ${results.length} comparison results`);
      }

      // Data comparison
      if (comparisonType === 'data' || comparisonType === 'both') {
        await job.updateProgress(comparisonType === 'data' ? 10 : 75);

        const tablesToCompare = config.tables || [];

        if (tablesToCompare.length === 0) {
          logger.info('No tables specified for data comparison');
        } else {
          logger.info(`Comparing data for ${tablesToCompare.length} tables...`);

          const dataResults = await dataComparator.compareTables(
            sourceConnectionId,
            targetConnectionId,
            tablesToCompare,
            'public',
            config
          );

          // Save data comparison results
          const dataResultsArray = [];
          for (const [tableName, dataDiff] of dataResults) {
            if (dataDiff.summary.modified > 0 || dataDiff.summary.missingInTarget > 0 || dataDiff.summary.missingInSource > 0) {
              dataResultsArray.push({
                jobId,
                objectType: 'table' as const,
                objectName: tableName,
                differenceType: 'modified' as const,
                differences: {
                  summary: dataDiff.summary,
                  differences: dataDiff.differences.slice(0, 1000), // Limit to first 1000 differences
                },
              });
            }
          }

          if (dataResultsArray.length > 0) {
            await ComparisonResult.bulkCreate(dataResultsArray);
            logger.info(`Saved ${dataResultsArray.length} data comparison results`);
          }
        }
      }

      await job.updateProgress(100);

      // Update job as completed
      const duration = Date.now() - new Date(job.timestamp).getTime();
      await ComparisonJob.update(
        {
          status: 'completed',
          progress: 100,
          completedAt: new Date(),
          duration,
        },
        { where: { id: jobId } }
      );

      logger.info(`Comparison job completed: ${jobId} (${duration}ms)`);

      return { success: true, jobId };
    } catch (error) {
      logger.error(`Comparison job failed: ${jobId}`, error);

      await ComparisonJob.update(
        {
          status: 'failed',
          error: error instanceof Error ? error.message : 'Unknown error',
          completedAt: new Date(),
        },
        { where: { id: jobId } }
      );

      throw error;
    }
  },
  {
    connection,
    concurrency: parseInt(process.env.JOB_CONCURRENCY || '5'),
    limiter: {
      max: 10,
      duration: 1000,
    },
  }
);

worker.on('completed', (job) => {
  logger.info(`Job ${job.id} completed`);
});

worker.on('failed', (job, err) => {
  logger.error(`Job ${job?.id} failed:`, err);
});

worker.on('error', (error) => {
  logger.error('Worker error:', error);
});

export default worker;
