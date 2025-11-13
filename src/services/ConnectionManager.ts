import { Pool, PoolClient, PoolConfig } from 'pg';
import { ConnectionConfig, ConnectionTestResult } from '@/types';
import { encrypt, decrypt } from '@/lib/encryption';
import { logger } from '@/lib/logger';
import Connection from '@/models/Connection';
import fs from 'fs';

class ConnectionManager {
  private pools: Map<string, Pool> = new Map();
  private readonly defaultPoolConfig: Partial<PoolConfig> = {
    max: 10,
    min: 2,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 30000,
  };

  /**
   * Create a new database connection configuration
   */
  async createConnection(config: ConnectionConfig, userId: string): Promise<Connection> {
    try {
      const encryptedPassword = encrypt(config.password);

      const connection = await Connection.create({
        name: config.name,
        host: config.host,
        port: config.port,
        database: config.database,
        username: config.username,
        encryptedPassword,
        sslEnabled: config.sslEnabled || false,
        sslCertPath: config.sslCertPath || null,
        connectionTimeout: config.connectionTimeout || 30000,
        environment: config.environment,
        tags: config.tags || [],
        createdBy: userId,
      });

      logger.info(`Connection created: ${connection.id} - ${connection.name}`);
      return connection;
    } catch (error) {
      logger.error('Error creating connection:', error);
      throw error;
    }
  }

  /**
   * Update an existing connection
   */
  async updateConnection(id: string, updates: Partial<ConnectionConfig>): Promise<Connection> {
    try {
      const connection = await Connection.findByPk(id);
      if (!connection) {
        throw new Error(`Connection not found: ${id}`);
      }

      // Encrypt password if provided
      if (updates.password) {
        updates.password = encrypt(updates.password) as any;
      }

      await connection.update(updates);

      // Close existing pool if connection details changed
      if (this.pools.has(id)) {
        await this.closePool(id);
      }

      logger.info(`Connection updated: ${id}`);
      return connection;
    } catch (error) {
      logger.error('Error updating connection:', error);
      throw error;
    }
  }

  /**
   * Delete a connection
   */
  async deleteConnection(id: string): Promise<void> {
    try {
      const connection = await Connection.findByPk(id);
      if (!connection) {
        throw new Error(`Connection not found: ${id}`);
      }

      // Close pool if exists
      if (this.pools.has(id)) {
        await this.closePool(id);
      }

      await connection.destroy();
      logger.info(`Connection deleted: ${id}`);
    } catch (error) {
      logger.error('Error deleting connection:', error);
      throw error;
    }
  }

  /**
   * Test a database connection
   */
  async testConnection(id: string): Promise<ConnectionTestResult> {
    const startTime = Date.now();

    try {
      const connection = await Connection.findByPk(id);
      if (!connection) {
        throw new Error(`Connection not found: ${id}`);
      }

      const client = await this.getClient(id);

      // Test query
      const result = await client.query('SELECT version(), now()');
      const latency = Date.now() - startTime;

      client.release();

      return {
        success: true,
        message: 'Connection successful',
        latency,
        serverVersion: result.rows[0].version,
      };
    } catch (error) {
      const latency = Date.now() - startTime;
      logger.error(`Connection test failed for ${id}:`, error);

      return {
        success: false,
        message: error instanceof Error ? error.message : 'Connection failed',
        latency,
      };
    }
  }

  /**
   * Get a database pool for a connection
   */
  async getPool(connectionId: string): Promise<Pool> {
    if (this.pools.has(connectionId)) {
      return this.pools.get(connectionId)!;
    }

    const connection = await Connection.findByPk(connectionId);
    if (!connection) {
      throw new Error(`Connection not found: ${connectionId}`);
    }

    const password = decrypt(connection.encryptedPassword);

    const poolConfig: PoolConfig = {
      host: connection.host,
      port: connection.port,
      database: connection.database,
      user: connection.username,
      password,
      ...this.defaultPoolConfig,
      connectionTimeoutMillis: connection.connectionTimeout,
    };

    // Add SSL configuration if enabled
    if (connection.sslEnabled) {
      poolConfig.ssl = {
        rejectUnauthorized: true,
      };

      if (connection.sslCertPath && fs.existsSync(connection.sslCertPath)) {
        poolConfig.ssl.ca = fs.readFileSync(connection.sslCertPath, 'utf8');
      }
    }

    const pool = new Pool(poolConfig);

    // Handle pool errors
    pool.on('error', (err) => {
      logger.error(`Pool error for connection ${connectionId}:`, err);
      this.pools.delete(connectionId);
    });

    this.pools.set(connectionId, pool);
    logger.debug(`Pool created for connection: ${connectionId}`);

    return pool;
  }

  /**
   * Get a database client from the pool
   */
  async getClient(connectionId: string): Promise<PoolClient> {
    const pool = await this.getPool(connectionId);
    return pool.connect();
  }

  /**
   * Execute a query on a connection
   */
  async query(connectionId: string, sql: string, params?: any[]): Promise<any> {
    const client = await this.getClient(connectionId);
    try {
      const result = await client.query(sql, params);
      return result;
    } finally {
      client.release();
    }
  }

  /**
   * Execute multiple queries in a transaction
   */
  async transaction(connectionId: string, queries: Array<{ sql: string; params?: any[] }>): Promise<any[]> {
    const client = await this.getClient(connectionId);
    const results: any[] = [];

    try {
      await client.query('BEGIN');

      for (const { sql, params } of queries) {
        const result = await client.query(sql, params);
        results.push(result);
      }

      await client.query('COMMIT');
      return results;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Close a connection pool
   */
  async closePool(connectionId: string): Promise<void> {
    const pool = this.pools.get(connectionId);
    if (pool) {
      await pool.end();
      this.pools.delete(connectionId);
      logger.debug(`Pool closed for connection: ${connectionId}`);
    }
  }

  /**
   * Close all connection pools
   */
  async closeAllPools(): Promise<void> {
    const closePromises = Array.from(this.pools.keys()).map((id) => this.closePool(id));
    await Promise.all(closePromises);
    logger.info('All connection pools closed');
  }

  /**
   * Get connection statistics
   */
  getPoolStats(connectionId: string): any {
    const pool = this.pools.get(connectionId);
    if (!pool) {
      return null;
    }

    return {
      totalCount: pool.totalCount,
      idleCount: pool.idleCount,
      waitingCount: pool.waitingCount,
    };
  }
}

// Singleton instance
export const connectionManager = new ConnectionManager();
export default connectionManager;
