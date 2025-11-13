/**
 * Database Migration Script
 *
 * This script runs database migrations and syncs Sequelize models
 */

const { initializeDatabase } = require('../src/lib/database');
const { logger } = require('../src/lib/logger');

async function migrate() {
  try {
    logger.info('Starting database migration...');

    await initializeDatabase();

    logger.info('Database migration completed successfully');
    process.exit(0);
  } catch (error) {
    logger.error('Database migration failed:', error);
    process.exit(1);
  }
}

migrate();
