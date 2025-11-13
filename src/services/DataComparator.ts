import { PoolClient } from 'pg';
import { DataDiff, RowDifference, ComparisonOptions } from '@/types';
import { logger } from '@/lib/logger';
import { hash } from '@/lib/encryption';
import connectionManager from './ConnectionManager';

class DataComparator {
  private readonly defaultChunkSize = 10000;

  /**
   * Compare data between two tables
   */
  async compareTable(
    sourceConnectionId: string,
    targetConnectionId: string,
    tableName: string,
    schema: string = 'public',
    options?: Partial<ComparisonOptions>
  ): Promise<DataDiff> {
    logger.info(`Comparing data for table: ${schema}.${tableName}`);

    const chunkSize = options?.chunkSize || this.defaultChunkSize;
    const maxRows = options?.maxRows;
    const comparisonKey = options?.dataComparisonKey || 'primary_key';

    // Get primary key columns
    const primaryKeyColumns = await this.getPrimaryKeyColumns(sourceConnectionId, schema, tableName);

    if (primaryKeyColumns.length === 0 && comparisonKey === 'primary_key') {
      throw new Error(`Table ${schema}.${tableName} has no primary key. Use 'unique_columns' or 'all_columns' comparison mode.`);
    }

    const keyColumns = comparisonKey === 'primary_key' ? primaryKeyColumns : await this.getUniqueColumns(sourceConnectionId, schema, tableName);

    if (keyColumns.length === 0) {
      logger.warn(`No unique columns found for ${schema}.${tableName}, using all columns`);
    }

    const differences: RowDifference[] = [];
    let offset = 0;
    let totalCompared = 0;

    while (true) {
      if (maxRows && totalCompared >= maxRows) {
        break;
      }

      const limit = maxRows ? Math.min(chunkSize, maxRows - totalCompared) : chunkSize;

      const chunkDiffs = await this.compareChunk(
        sourceConnectionId,
        targetConnectionId,
        schema,
        tableName,
        keyColumns,
        offset,
        limit
      );

      differences.push(...chunkDiffs);
      totalCompared += limit;

      // If we got fewer rows than chunk size, we've reached the end
      if (chunkDiffs.length < limit && chunkDiffs.length === 0) {
        break;
      }

      offset += limit;

      // Log progress
      if (offset % (chunkSize * 10) === 0) {
        logger.info(`Compared ${offset} rows for ${schema}.${tableName}`);
      }
    }

    const summary = {
      missingInTarget: differences.filter((d) => d.type === 'missing_in_target').length,
      missingInSource: differences.filter((d) => d.type === 'missing_in_source').length,
      modified: differences.filter((d) => d.type === 'modified').length,
      identical: totalCompared - differences.length,
      totalCompared,
    };

    logger.info(`Data comparison completed for ${schema}.${tableName}:`, summary);

    return {
      tableName,
      differences,
      summary,
    };
  }

  /**
   * Compare a chunk of data
   */
  private async compareChunk(
    sourceConnectionId: string,
    targetConnectionId: string,
    schema: string,
    tableName: string,
    keyColumns: string[],
    offset: number,
    limit: number
  ): Promise<RowDifference[]> {
    const [sourceClient, targetClient] = await Promise.all([
      connectionManager.getClient(sourceConnectionId),
      connectionManager.getClient(targetConnectionId),
    ]);

    try {
      const orderBy = keyColumns.length > 0 ? keyColumns.join(', ') : '1';

      // Fetch data from both databases
      const query = `SELECT * FROM ${schema}.${tableName} ORDER BY ${orderBy} LIMIT $1 OFFSET $2`;

      const [sourceResult, targetResult] = await Promise.all([
        sourceClient.query(query, [limit, offset]),
        targetClient.query(query, [limit, offset]),
      ]);

      const sourceRows = sourceResult.rows;
      const targetRows = targetResult.rows;

      return this.compareRows(sourceRows, targetRows, keyColumns);
    } finally {
      sourceClient.release();
      targetClient.release();
    }
  }

  /**
   * Compare rows and identify differences
   */
  private compareRows(sourceRows: any[], targetRows: any[], keyColumns: string[]): RowDifference[] {
    const differences: RowDifference[] = [];

    // Create maps for efficient lookup
    const sourceMap = new Map<string, any>();
    const targetMap = new Map<string, any>();

    // Build source map
    for (const row of sourceRows) {
      const key = this.getRowKey(row, keyColumns);
      sourceMap.set(key, row);
    }

    // Build target map
    for (const row of targetRows) {
      const key = this.getRowKey(row, keyColumns);
      targetMap.set(key, row);
    }

    // Find missing in target and modified rows
    for (const [key, sourceRow] of sourceMap) {
      const targetRow = targetMap.get(key);

      if (!targetRow) {
        differences.push({
          primaryKey: this.extractKey(sourceRow, keyColumns),
          type: 'missing_in_target',
          sourceRow,
        });
      } else {
        // Compare row hashes
        const sourceHash = hash(JSON.stringify(this.sortObject(sourceRow)));
        const targetHash = hash(JSON.stringify(this.sortObject(targetRow)));

        if (sourceHash !== targetHash) {
          const modifiedColumns = this.findModifiedColumns(sourceRow, targetRow);

          differences.push({
            primaryKey: this.extractKey(sourceRow, keyColumns),
            type: 'modified',
            sourceRow,
            targetRow,
            modifiedColumns,
          });
        }
      }
    }

    // Find missing in source
    for (const [key, targetRow] of targetMap) {
      if (!sourceMap.has(key)) {
        differences.push({
          primaryKey: this.extractKey(targetRow, keyColumns),
          type: 'missing_in_source',
          targetRow,
        });
      }
    }

    return differences;
  }

  /**
   * Get row key from key columns
   */
  private getRowKey(row: any, keyColumns: string[]): string {
    if (keyColumns.length === 0) {
      // Use full row hash if no key columns
      return hash(JSON.stringify(this.sortObject(row)));
    }

    const keyValues = keyColumns.map((col) => String(row[col] ?? 'NULL'));
    return keyValues.join('|');
  }

  /**
   * Extract key values from row
   */
  private extractKey(row: any, keyColumns: string[]): Record<string, any> {
    const key: Record<string, any> = {};

    if (keyColumns.length === 0) {
      return row;
    }

    for (const col of keyColumns) {
      key[col] = row[col];
    }

    return key;
  }

  /**
   * Find modified columns between two rows
   */
  private findModifiedColumns(sourceRow: any, targetRow: any): string[] {
    const modifiedColumns: string[] = [];
    const allColumns = new Set([...Object.keys(sourceRow), ...Object.keys(targetRow)]);

    for (const column of allColumns) {
      const sourceValue = sourceRow[column];
      const targetValue = targetRow[column];

      // Handle null comparisons
      if (sourceValue === null && targetValue === null) {
        continue;
      }

      if (sourceValue === null || targetValue === null) {
        modifiedColumns.push(column);
        continue;
      }

      // Handle date comparisons
      if (sourceValue instanceof Date && targetValue instanceof Date) {
        if (sourceValue.getTime() !== targetValue.getTime()) {
          modifiedColumns.push(column);
        }
        continue;
      }

      // Handle object/array comparisons
      if (typeof sourceValue === 'object' && typeof targetValue === 'object') {
        if (JSON.stringify(sourceValue) !== JSON.stringify(targetValue)) {
          modifiedColumns.push(column);
        }
        continue;
      }

      // Simple value comparison
      if (sourceValue !== targetValue) {
        modifiedColumns.push(column);
      }
    }

    return modifiedColumns;
  }

  /**
   * Get primary key columns for a table
   */
  private async getPrimaryKeyColumns(connectionId: string, schema: string, tableName: string): Promise<string[]> {
    const query = `
      SELECT a.attname as column_name
      FROM pg_index i
      JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
      WHERE i.indrelid = $1::regclass AND i.indisprimary
      ORDER BY array_position(i.indkey, a.attnum);
    `;

    const { rows } = await connectionManager.query(connectionId, query, [`${schema}.${tableName}`]);
    return rows.map((row) => row.column_name);
  }

  /**
   * Get unique columns for a table
   */
  private async getUniqueColumns(connectionId: string, schema: string, tableName: string): Promise<string[]> {
    const query = `
      SELECT a.attname as column_name
      FROM pg_index i
      JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
      WHERE i.indrelid = $1::regclass AND i.indisunique
      ORDER BY array_position(i.indkey, a.attnum)
      LIMIT 1;
    `;

    const { rows } = await connectionManager.query(connectionId, query, [`${schema}.${tableName}`]);
    return rows.map((row) => row.column_name);
  }

  /**
   * Sort object keys for consistent hashing
   */
  private sortObject(obj: any): any {
    if (obj === null || typeof obj !== 'object') {
      return obj;
    }

    if (Array.isArray(obj)) {
      return obj.map((item) => this.sortObject(item));
    }

    const sorted: any = {};
    Object.keys(obj)
      .sort()
      .forEach((key) => {
        sorted[key] = this.sortObject(obj[key]);
      });

    return sorted;
  }

  /**
   * Get row count for a table
   */
  async getRowCount(connectionId: string, schema: string, tableName: string): Promise<number> {
    const query = `SELECT COUNT(*) as count FROM ${schema}.${tableName}`;
    const { rows } = await connectionManager.query(connectionId, query);
    return parseInt(rows[0].count);
  }

  /**
   * Compare multiple tables in parallel
   */
  async compareTables(
    sourceConnectionId: string,
    targetConnectionId: string,
    tableNames: string[],
    schema: string = 'public',
    options?: Partial<ComparisonOptions>
  ): Promise<Map<string, DataDiff>> {
    const maxParallel = parseInt(process.env.MAX_PARALLEL_TABLES || '10');
    const results = new Map<string, DataDiff>();

    // Process in batches
    for (let i = 0; i < tableNames.length; i += maxParallel) {
      const batch = tableNames.slice(i, i + maxParallel);

      const batchResults = await Promise.all(
        batch.map(async (tableName) => {
          try {
            const diff = await this.compareTable(sourceConnectionId, targetConnectionId, tableName, schema, options);
            return { tableName, diff };
          } catch (error) {
            logger.error(`Error comparing table ${tableName}:`, error);
            throw error;
          }
        })
      );

      batchResults.forEach(({ tableName, diff }) => {
        results.set(tableName, diff);
      });
    }

    return results;
  }
}

export const dataComparator = new DataComparator();
export default dataComparator;
