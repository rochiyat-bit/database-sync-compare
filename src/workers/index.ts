/**
 * Worker Process Entry Point
 *
 * This file starts all background workers for processing jobs.
 * Run with: node dist/workers/index.js
 */

import { logger } from '@/lib/logger';
import { initializeDatabase } from '@/lib/database';
import comparisonWorker from './comparison.worker';
import syncWorker from './sync.worker';

async function startWorkers() {
  try {
    logger.info('Starting workers...');

    // Initialize database connection
    await initializeDatabase();

    logger.info('Comparison worker started');
    logger.info('Sync worker started');

    // Handle graceful shutdown
    process.on('SIGTERM', async () => {
      logger.info('SIGTERM received, closing workers...');
      await comparisonWorker.close();
      await syncWorker.close();
      process.exit(0);
    });

    process.on('SIGINT', async () => {
      logger.info('SIGINT received, closing workers...');
      await comparisonWorker.close();
      await syncWorker.close();
      process.exit(0);
    });
  } catch (error) {
    logger.error('Failed to start workers:', error);
    process.exit(1);
  }
}

// Start workers if this file is run directly
if (require.main === module) {
  startWorkers();
}

export { comparisonWorker, syncWorker };
