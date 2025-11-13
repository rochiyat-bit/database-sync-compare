import { Sequelize } from 'sequelize';
import { logger } from './logger';

const sequelize = new Sequelize({
  host: process.env.METADATA_DB_HOST || 'localhost',
  port: parseInt(process.env.METADATA_DB_PORT || '5432'),
  database: process.env.METADATA_DB_NAME || 'db_sync_metadata',
  username: process.env.METADATA_DB_USER || 'postgres',
  password: process.env.METADATA_DB_PASSWORD || '',
  dialect: 'postgres',
  logging: process.env.NODE_ENV === 'development' ? (msg) => logger.debug(msg) : false,
  pool: {
    max: parseInt(process.env.METADATA_DB_POOL_MAX || '10'),
    min: parseInt(process.env.METADATA_DB_POOL_MIN || '2'),
    acquire: 30000,
    idle: parseInt(process.env.METADATA_DB_POOL_IDLE || '30000'),
  },
  define: {
    timestamps: true,
    underscored: true,
    freezeTableName: true,
  },
});

export async function initializeDatabase() {
  try {
    await sequelize.authenticate();
    logger.info('Database connection established successfully');

    // Sync models in development
    if (process.env.NODE_ENV === 'development') {
      await sequelize.sync({ alter: true });
      logger.info('Database models synchronized');
    }
  } catch (error) {
    logger.error('Unable to connect to database:', error);
    throw error;
  }
}

export async function closeDatabase() {
  try {
    await sequelize.close();
    logger.info('Database connection closed');
  } catch (error) {
    logger.error('Error closing database connection:', error);
    throw error;
  }
}

export default sequelize;
