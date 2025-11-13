import { SyncOptions, SyncResult, SyncScript, SyncError, SchemaDiff, DataDiff, TableDifference } from '@/types';
import { logger } from '@/lib/logger';
import connectionManager from './ConnectionManager';
import { PoolClient } from 'pg';

class SyncExecutor {
  /**
   * Generate SQL scripts from schema differences
   */
  generateSchemaSyncScripts(diff: SchemaDiff, direction: 'source_to_target' | 'target_to_source' = 'source_to_target'): SyncScript[] {
    const scripts: SyncScript[] = [];
    let order = 0;

    // Process tables
    for (const tableDiff of diff.tables) {
      if (tableDiff.type === 'added' && direction === 'source_to_target') {
        // Create new table
        scripts.push(...this.generateCreateTableScript(tableDiff, order++));
      } else if (tableDiff.type === 'removed' && direction === 'source_to_target') {
        // Drop table
        scripts.push({
          type: 'DDL',
          operation: 'DROP',
          sql: `DROP TABLE IF EXISTS ${tableDiff.name} CASCADE;`,
          tableName: tableDiff.name,
          order: order++,
        });
      } else if (tableDiff.type === 'modified') {
        // Alter table
        scripts.push(...this.generateAlterTableScripts(tableDiff, direction, order));
        order += scripts.length;
      }
    }

    // Process views
    for (const viewDiff of diff.views) {
      if ((viewDiff.type === 'added' || viewDiff.type === 'modified') && direction === 'source_to_target') {
        const definition = viewDiff.sourceValue?.definition || viewDiff.targetValue?.definition;
        scripts.push({
          type: 'DDL',
          operation: 'CREATE',
          sql: `CREATE OR REPLACE VIEW ${viewDiff.name} AS ${definition};`,
          tableName: viewDiff.name,
          order: order++,
        });
      } else if (viewDiff.type === 'removed' && direction === 'source_to_target') {
        scripts.push({
          type: 'DDL',
          operation: 'DROP',
          sql: `DROP VIEW IF EXISTS ${viewDiff.name} CASCADE;`,
          tableName: viewDiff.name,
          order: order++,
        });
      }
    }

    // Process functions
    for (const funcDiff of diff.functions) {
      if ((funcDiff.type === 'added' || funcDiff.type === 'modified') && direction === 'source_to_target') {
        const definition = funcDiff.sourceValue?.definition || funcDiff.targetValue?.definition;
        if (definition) {
          scripts.push({
            type: 'DDL',
            operation: 'CREATE',
            sql: definition,
            order: order++,
          });
        }
      } else if (funcDiff.type === 'removed' && direction === 'source_to_target') {
        const func = funcDiff.targetValue;
        scripts.push({
          type: 'DDL',
          operation: 'DROP',
          sql: `DROP FUNCTION IF EXISTS ${func.name}(${func.arguments}) CASCADE;`,
          order: order++,
        });
      }
    }

    return scripts.sort((a, b) => a.order - b.order);
  }

  /**
   * Generate CREATE TABLE script
   */
  private generateCreateTableScript(tableDiff: TableDifference, startOrder: number): SyncScript[] {
    const scripts: SyncScript[] = [];
    const table = tableDiff.source!;

    // Generate column definitions
    const columnDefs = table.columns.map((col) => {
      let def = `${col.name} ${col.dataType}`;

      if (col.characterMaximumLength) {
        def += `(${col.characterMaximumLength})`;
      } else if (col.numericPrecision) {
        def += `(${col.numericPrecision}${col.numericScale ? ',' + col.numericScale : ''})`;
      }

      if (!col.isNullable) {
        def += ' NOT NULL';
      }

      if (col.defaultValue) {
        def += ` DEFAULT ${col.defaultValue}`;
      }

      return def;
    });

    // Add constraints
    const constraints = table.constraints.map((constraint) => {
      if (constraint.type === 'PRIMARY KEY') {
        return `CONSTRAINT ${constraint.name} PRIMARY KEY (${constraint.columns.join(', ')})`;
      } else if (constraint.type === 'FOREIGN KEY') {
        return `CONSTRAINT ${constraint.name} FOREIGN KEY (${constraint.columns.join(', ')}) REFERENCES ${constraint.referencedTable}(${constraint.referencedColumns?.join(', ')})`;
      } else if (constraint.type === 'UNIQUE') {
        return `CONSTRAINT ${constraint.name} UNIQUE (${constraint.columns.join(', ')})`;
      } else if (constraint.type === 'CHECK') {
        return `CONSTRAINT ${constraint.name} CHECK (${constraint.checkClause})`;
      }
      return '';
    });

    const allDefs = [...columnDefs, ...constraints.filter((c) => c)];

    scripts.push({
      type: 'DDL',
      operation: 'CREATE',
      sql: `CREATE TABLE ${table.name} (\n  ${allDefs.join(',\n  ')}\n);`,
      tableName: table.name,
      order: startOrder,
    });

    // Create indexes
    table.indexes.forEach((index, i) => {
      scripts.push({
        type: 'DDL',
        operation: 'CREATE',
        sql: index.definition + ';',
        tableName: table.name,
        order: startOrder + i + 1,
      });
    });

    return scripts;
  }

  /**
   * Generate ALTER TABLE scripts
   */
  private generateAlterTableScripts(tableDiff: TableDifference, direction: string, startOrder: number): SyncScript[] {
    const scripts: SyncScript[] = [];
    let order = startOrder;

    // Column changes
    if (tableDiff.columnDifferences) {
      for (const colDiff of tableDiff.columnDifferences) {
        if (colDiff.type === 'added' && direction === 'source_to_target') {
          const col = colDiff.sourceValue!;
          let sql = `ALTER TABLE ${tableDiff.name} ADD COLUMN ${col.name} ${col.dataType}`;

          if (col.characterMaximumLength) {
            sql += `(${col.characterMaximumLength})`;
          }

          if (!col.isNullable) {
            sql += ' NOT NULL';
          }

          if (col.defaultValue) {
            sql += ` DEFAULT ${col.defaultValue}`;
          }

          sql += ';';

          scripts.push({
            type: 'DDL',
            operation: 'ALTER',
            sql,
            tableName: tableDiff.name,
            order: order++,
          });
        } else if (colDiff.type === 'removed' && direction === 'source_to_target') {
          scripts.push({
            type: 'DDL',
            operation: 'ALTER',
            sql: `ALTER TABLE ${tableDiff.name} DROP COLUMN ${colDiff.name};`,
            tableName: tableDiff.name,
            order: order++,
          });
        } else if (colDiff.type === 'modified') {
          // Alter column
          const sourceCol = colDiff.sourceValue!;
          const targetCol = colDiff.targetValue!;

          if (colDiff.changes?.dataType) {
            scripts.push({
              type: 'DDL',
              operation: 'ALTER',
              sql: `ALTER TABLE ${tableDiff.name} ALTER COLUMN ${colDiff.name} TYPE ${sourceCol.dataType};`,
              tableName: tableDiff.name,
              order: order++,
            });
          }

          if (colDiff.changes?.isNullable) {
            const nullClause = sourceCol.isNullable ? 'DROP NOT NULL' : 'SET NOT NULL';
            scripts.push({
              type: 'DDL',
              operation: 'ALTER',
              sql: `ALTER TABLE ${tableDiff.name} ALTER COLUMN ${colDiff.name} ${nullClause};`,
              tableName: tableDiff.name,
              order: order++,
            });
          }

          if (colDiff.changes?.defaultValue) {
            if (sourceCol.defaultValue) {
              scripts.push({
                type: 'DDL',
                operation: 'ALTER',
                sql: `ALTER TABLE ${tableDiff.name} ALTER COLUMN ${colDiff.name} SET DEFAULT ${sourceCol.defaultValue};`,
                tableName: tableDiff.name,
                order: order++,
              });
            } else {
              scripts.push({
                type: 'DDL',
                operation: 'ALTER',
                sql: `ALTER TABLE ${tableDiff.name} ALTER COLUMN ${colDiff.name} DROP DEFAULT;`,
                tableName: tableDiff.name,
                order: order++,
              });
            }
          }
        }
      }
    }

    // Index changes
    if (tableDiff.indexDifferences) {
      for (const indexDiff of tableDiff.indexDifferences) {
        if (indexDiff.type === 'removed' && direction === 'source_to_target') {
          scripts.push({
            type: 'DDL',
            operation: 'DROP',
            sql: `DROP INDEX IF EXISTS ${indexDiff.name};`,
            tableName: tableDiff.name,
            order: order++,
          });
        } else if ((indexDiff.type === 'added' || indexDiff.type === 'modified') && direction === 'source_to_target') {
          // Drop and recreate
          if (indexDiff.type === 'modified') {
            scripts.push({
              type: 'DDL',
              operation: 'DROP',
              sql: `DROP INDEX IF EXISTS ${indexDiff.name};`,
              tableName: tableDiff.name,
              order: order++,
            });
          }

          const index = indexDiff.sourceValue;
          if (index?.definition) {
            scripts.push({
              type: 'DDL',
              operation: 'CREATE',
              sql: index.definition + ';',
              tableName: tableDiff.name,
              order: order++,
            });
          }
        }
      }
    }

    return scripts;
  }

  /**
   * Generate SQL scripts from data differences
   */
  generateDataSyncScripts(dataDiff: DataDiff): SyncScript[] {
    const scripts: SyncScript[] = [];
    let order = 0;

    for (const rowDiff of dataDiff.differences) {
      if (rowDiff.type === 'missing_in_target') {
        // INSERT
        const row = rowDiff.sourceRow!;
        const columns = Object.keys(row);
        const values = columns.map((col) => this.formatValue(row[col]));

        scripts.push({
          type: 'DML',
          operation: 'INSERT',
          sql: `INSERT INTO ${dataDiff.tableName} (${columns.join(', ')}) VALUES (${values.join(', ')});`,
          tableName: dataDiff.tableName,
          affectedRows: 1,
          order: order++,
        });
      } else if (rowDiff.type === 'missing_in_source') {
        // DELETE
        const whereClause = this.buildWhereClause(rowDiff.primaryKey);

        scripts.push({
          type: 'DML',
          operation: 'DELETE',
          sql: `DELETE FROM ${dataDiff.tableName} WHERE ${whereClause};`,
          tableName: dataDiff.tableName,
          affectedRows: 1,
          order: order++,
        });
      } else if (rowDiff.type === 'modified') {
        // UPDATE
        const setClauses = rowDiff.modifiedColumns!.map((col) => `${col} = ${this.formatValue(rowDiff.sourceRow![col])}`);
        const whereClause = this.buildWhereClause(rowDiff.primaryKey);

        scripts.push({
          type: 'DML',
          operation: 'UPDATE',
          sql: `UPDATE ${dataDiff.tableName} SET ${setClauses.join(', ')} WHERE ${whereClause};`,
          tableName: dataDiff.tableName,
          affectedRows: 1,
          order: order++,
        });
      }
    }

    return scripts;
  }

  /**
   * Execute sync operation
   */
  async executeSync(
    connectionId: string,
    scripts: SyncScript[],
    options: SyncOptions
  ): Promise<SyncResult> {
    const startTime = Date.now();
    const errors: SyncError[] = [];
    let scriptsExecuted = 0;
    let totalRowsAffected = 0;

    logger.info(`Starting sync execution: ${scripts.length} scripts`);

    if (options.dryRun) {
      logger.info('DRY RUN MODE - No changes will be made');
      return {
        success: true,
        status: 'completed',
        scriptsExecuted: scripts.length,
        rowsAffected: 0,
        duration: Date.now() - startTime,
      };
    }

    const client = await connectionManager.getClient(connectionId);

    try {
      if (options.transactional) {
        await client.query('BEGIN');
      }

      for (const script of scripts) {
        try {
          const result = await client.query(script.sql);
          scriptsExecuted++;
          totalRowsAffected += result.rowCount || 0;

          logger.debug(`Executed: ${script.sql.substring(0, 100)}...`);
        } catch (error) {
          const syncError: SyncError = {
            script: script.sql,
            error: error instanceof Error ? error.message : 'Unknown error',
            timestamp: new Date(),
          };

          errors.push(syncError);
          logger.error(`Error executing script:`, syncError);

          if (options.stopOnError) {
            throw error;
          }
        }
      }

      if (options.transactional) {
        await client.query('COMMIT');
      }

      const duration = Date.now() - startTime;

      logger.info(`Sync completed: ${scriptsExecuted}/${scripts.length} scripts executed, ${totalRowsAffected} rows affected`);

      return {
        success: errors.length === 0,
        status: errors.length === 0 ? 'completed' : 'failed',
        scriptsExecuted,
        rowsAffected: totalRowsAffected,
        duration,
        errors: errors.length > 0 ? errors : undefined,
      };
    } catch (error) {
      if (options.transactional) {
        await client.query('ROLLBACK');
        logger.info('Transaction rolled back');
      }

      const duration = Date.now() - startTime;

      return {
        success: false,
        status: 'failed',
        scriptsExecuted,
        rowsAffected: totalRowsAffected,
        duration,
        errors,
      };
    } finally {
      client.release();
    }
  }

  /**
   * Generate rollback script
   */
  generateRollbackScript(scripts: SyncScript[], originalDiff: SchemaDiff | DataDiff): string {
    const rollbackStatements: string[] = [];

    // Reverse the order and invert operations
    for (let i = scripts.length - 1; i >= 0; i--) {
      const script = scripts[i];

      if (script.type === 'DDL') {
        if (script.operation === 'CREATE') {
          rollbackStatements.push(`DROP ${this.getObjectType(script.sql)} IF EXISTS ${script.tableName} CASCADE;`);
        } else if (script.operation === 'DROP') {
          // Cannot easily rollback a DROP, would need original definition
          rollbackStatements.push(`-- WARNING: Cannot auto-rollback DROP operation for ${script.tableName}`);
        } else if (script.operation === 'ALTER') {
          rollbackStatements.push(`-- WARNING: Manual review required for ALTER rollback: ${script.sql}`);
        }
      } else if (script.type === 'DML') {
        // For DML, we'd need to store before/after values
        rollbackStatements.push(`-- DML rollback for: ${script.sql}`);
      }
    }

    return rollbackStatements.join('\n');
  }

  /**
   * Helper: Format value for SQL
   */
  private formatValue(value: any): string {
    if (value === null || value === undefined) {
      return 'NULL';
    }

    if (typeof value === 'number' || typeof value === 'boolean') {
      return String(value);
    }

    if (value instanceof Date) {
      return `'${value.toISOString()}'`;
    }

    if (typeof value === 'object') {
      return `'${JSON.stringify(value).replace(/'/g, "''")}'`;
    }

    // String - escape single quotes
    return `'${String(value).replace(/'/g, "''")}'`;
  }

  /**
   * Helper: Build WHERE clause from key
   */
  private buildWhereClause(key: Record<string, any>): string {
    const conditions = Object.entries(key).map(([col, val]) => `${col} = ${this.formatValue(val)}`);
    return conditions.join(' AND ');
  }

  /**
   * Helper: Get object type from SQL
   */
  private getObjectType(sql: string): string {
    if (sql.includes('CREATE TABLE')) return 'TABLE';
    if (sql.includes('CREATE VIEW')) return 'VIEW';
    if (sql.includes('CREATE INDEX')) return 'INDEX';
    if (sql.includes('CREATE FUNCTION')) return 'FUNCTION';
    return 'OBJECT';
  }
}

export const syncExecutor = new SyncExecutor();
export default syncExecutor;
