import { PoolClient } from 'pg';
import {
  DatabaseSchema,
  TableSchema,
  ColumnDefinition,
  ConstraintDefinition,
  IndexDefinition,
  ViewDefinition,
  FunctionDefinition,
  SequenceDefinition,
  SchemaDiff,
  TableDifference,
  ColumnDifference,
  ObjectDifference,
  DifferenceType,
  TriggerDefinition,
} from '@/types';
import { logger } from '@/lib/logger';
import { hash } from '@/lib/encryption';
import connectionManager from './ConnectionManager';

class SchemaComparator {
  /**
   * Extract complete database schema
   */
  async extractSchema(connectionId: string): Promise<DatabaseSchema> {
    logger.info(`Extracting schema for connection: ${connectionId}`);

    const [tables, views, functions, sequences] = await Promise.all([
      this.extractTables(connectionId),
      this.extractViews(connectionId),
      this.extractFunctions(connectionId),
      this.extractSequences(connectionId),
    ]);

    return { tables, views, functions, sequences };
  }

  /**
   * Extract all tables with their metadata
   */
  private async extractTables(connectionId: string): Promise<TableSchema[]> {
    const client = await connectionManager.getClient(connectionId);

    try {
      // Get all tables from public schema
      const tablesQuery = `
        SELECT table_schema, table_name
        FROM information_schema.tables
        WHERE table_schema NOT IN ('pg_catalog', 'information_schema')
          AND table_type = 'BASE TABLE'
        ORDER BY table_schema, table_name;
      `;

      const { rows: tables } = await client.query(tablesQuery);

      const tableSchemas: TableSchema[] = [];

      for (const table of tables) {
        const columns = await this.extractColumns(client, table.table_schema, table.table_name);
        const constraints = await this.extractConstraints(client, table.table_schema, table.table_name);
        const indexes = await this.extractIndexes(client, table.table_schema, table.table_name);
        const triggers = await this.extractTriggers(client, table.table_schema, table.table_name);

        tableSchemas.push({
          schema: table.table_schema,
          name: table.table_name,
          columns,
          constraints,
          indexes,
          triggers,
        });
      }

      return tableSchemas;
    } finally {
      client.release();
    }
  }

  /**
   * Extract columns for a table
   */
  private async extractColumns(client: PoolClient, schema: string, tableName: string): Promise<ColumnDefinition[]> {
    const query = `
      SELECT
        column_name,
        data_type,
        is_nullable,
        column_default,
        character_maximum_length,
        numeric_precision,
        numeric_scale,
        is_identity,
        identity_generation
      FROM information_schema.columns
      WHERE table_schema = $1 AND table_name = $2
      ORDER BY ordinal_position;
    `;

    const { rows } = await client.query(query, [schema, tableName]);

    return rows.map((row) => ({
      name: row.column_name,
      dataType: row.data_type,
      isNullable: row.is_nullable === 'YES',
      defaultValue: row.column_default,
      characterMaximumLength: row.character_maximum_length,
      numericPrecision: row.numeric_precision,
      numericScale: row.numeric_scale,
      isIdentity: row.is_identity === 'YES',
      identityGeneration: row.identity_generation,
    }));
  }

  /**
   * Extract constraints for a table
   */
  private async extractConstraints(client: PoolClient, schema: string, tableName: string): Promise<ConstraintDefinition[]> {
    const query = `
      SELECT
        tc.constraint_name,
        tc.constraint_type,
        array_agg(kcu.column_name ORDER BY kcu.ordinal_position) as columns,
        ccu.table_name as referenced_table,
        array_agg(ccu.column_name ORDER BY kcu.ordinal_position) as referenced_columns,
        rc.update_rule,
        rc.delete_rule,
        cc.check_clause
      FROM information_schema.table_constraints tc
      LEFT JOIN information_schema.key_column_usage kcu
        ON tc.constraint_name = kcu.constraint_name
        AND tc.table_schema = kcu.table_schema
      LEFT JOIN information_schema.constraint_column_usage ccu
        ON tc.constraint_name = ccu.constraint_name
        AND tc.table_schema = ccu.table_schema
      LEFT JOIN information_schema.referential_constraints rc
        ON tc.constraint_name = rc.constraint_name
        AND tc.table_schema = rc.constraint_schema
      LEFT JOIN information_schema.check_constraints cc
        ON tc.constraint_name = cc.constraint_name
        AND tc.table_schema = cc.constraint_schema
      WHERE tc.table_schema = $1 AND tc.table_name = $2
      GROUP BY tc.constraint_name, tc.constraint_type, ccu.table_name,
               rc.update_rule, rc.delete_rule, cc.check_clause
      ORDER BY tc.constraint_name;
    `;

    const { rows } = await client.query(query, [schema, tableName]);

    return rows.map((row) => ({
      name: row.constraint_name,
      type: row.constraint_type,
      columns: row.columns.filter((c: any) => c !== null),
      referencedTable: row.referenced_table,
      referencedColumns: row.referenced_columns?.filter((c: any) => c !== null),
      updateRule: row.update_rule,
      deleteRule: row.delete_rule,
      checkClause: row.check_clause,
    }));
  }

  /**
   * Extract indexes for a table
   */
  private async extractIndexes(client: PoolClient, schema: string, tableName: string): Promise<IndexDefinition[]> {
    const query = `
      SELECT
        i.relname as index_name,
        array_agg(a.attname ORDER BY array_position(ix.indkey, a.attnum)) as columns,
        ix.indisunique as is_unique,
        am.amname as index_type,
        pg_get_indexdef(i.oid) as definition
      FROM pg_class t
      JOIN pg_index ix ON t.oid = ix.indrelid
      JOIN pg_class i ON i.oid = ix.indexrelid
      JOIN pg_am am ON i.relam = am.oid
      JOIN pg_namespace n ON t.relnamespace = n.oid
      JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = ANY(ix.indkey)
      WHERE n.nspname = $1 AND t.relname = $2
        AND NOT ix.indisprimary
      GROUP BY i.relname, ix.indisunique, am.amname, i.oid
      ORDER BY i.relname;
    `;

    const { rows } = await client.query(query, [schema, tableName]);

    return rows.map((row) => ({
      name: row.index_name,
      columns: row.columns,
      isUnique: row.is_unique,
      indexType: row.index_type,
      definition: row.definition,
    }));
  }

  /**
   * Extract triggers for a table
   */
  private async extractTriggers(client: PoolClient, schema: string, tableName: string): Promise<TriggerDefinition[]> {
    const query = `
      SELECT
        trigger_name,
        action_timing,
        event_manipulation,
        pg_get_triggerdef(pg_trigger.oid) as definition
      FROM information_schema.triggers
      JOIN pg_trigger ON trigger_name = tgname
      JOIN pg_class ON pg_trigger.tgrelid = pg_class.oid
      JOIN pg_namespace ON pg_class.relnamespace = pg_namespace.oid
      WHERE event_object_schema = $1 AND event_object_table = $2
      ORDER BY trigger_name;
    `;

    const { rows } = await client.query(query, [schema, tableName]);

    return rows.map((row) => ({
      name: row.trigger_name,
      timing: row.action_timing,
      event: row.event_manipulation,
      definition: row.definition,
    }));
  }

  /**
   * Extract all views
   */
  private async extractViews(connectionId: string): Promise<ViewDefinition[]> {
    const query = `
      SELECT
        table_schema,
        table_name,
        view_definition
      FROM information_schema.views
      WHERE table_schema NOT IN ('pg_catalog', 'information_schema')
      ORDER BY table_schema, table_name;
    `;

    const { rows } = await connectionManager.query(connectionId, query);

    return rows.map((row) => ({
      schema: row.table_schema,
      name: row.table_name,
      definition: row.view_definition,
    }));
  }

  /**
   * Extract all functions
   */
  private async extractFunctions(connectionId: string): Promise<FunctionDefinition[]> {
    const query = `
      SELECT
        n.nspname as schema,
        p.proname as name,
        l.lanname as language,
        pg_catalog.pg_get_function_result(p.oid) as return_type,
        pg_catalog.pg_get_function_arguments(p.oid) as arguments,
        pg_catalog.pg_get_functiondef(p.oid) as definition
      FROM pg_proc p
      JOIN pg_namespace n ON p.pronamespace = n.oid
      JOIN pg_language l ON p.prolang = l.oid
      WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
        AND p.prokind = 'f'
      ORDER BY n.nspname, p.proname;
    `;

    const { rows } = await connectionManager.query(connectionId, query);

    return rows.map((row) => ({
      schema: row.schema,
      name: row.name,
      language: row.language,
      returnType: row.return_type,
      arguments: row.arguments,
      definition: row.definition,
    }));
  }

  /**
   * Extract all sequences
   */
  private async extractSequences(connectionId: string): Promise<SequenceDefinition[]> {
    const query = `
      SELECT
        sequence_schema,
        sequence_name,
        data_type,
        start_value,
        increment,
        minimum_value,
        maximum_value,
        cycle_option
      FROM information_schema.sequences
      WHERE sequence_schema NOT IN ('pg_catalog', 'information_schema')
      ORDER BY sequence_schema, sequence_name;
    `;

    const { rows } = await connectionManager.query(connectionId, query);

    return rows.map((row) => ({
      schema: row.sequence_schema,
      name: row.sequence_name,
      dataType: row.data_type,
      startValue: row.start_value,
      incrementBy: row.increment,
      minValue: row.minimum_value,
      maxValue: row.maximum_value,
      cacheSize: row.cycle_option,
    }));
  }

  /**
   * Compare two database schemas
   */
  async compareSchemas(sourceSchema: DatabaseSchema, targetSchema: DatabaseSchema): Promise<SchemaDiff> {
    logger.info('Comparing schemas...');

    const tableDiffs = this.compareTables(sourceSchema.tables, targetSchema.tables);
    const viewDiffs = this.compareObjects(sourceSchema.views, targetSchema.views, 'view');
    const functionDiffs = this.compareObjects(sourceSchema.functions, targetSchema.functions, 'function');
    const sequenceDiffs = this.compareObjects(sourceSchema.sequences, targetSchema.sequences, 'sequence');

    const summary = {
      added: 0,
      removed: 0,
      modified: 0,
      identical: 0,
    };

    const allDiffs = [...tableDiffs, ...viewDiffs, ...functionDiffs, ...sequenceDiffs];
    allDiffs.forEach((diff) => {
      if (diff.type === 'added') summary.added++;
      else if (diff.type === 'removed') summary.removed++;
      else if (diff.type === 'modified') summary.modified++;
      else if (diff.type === 'identical') summary.identical++;
    });

    return {
      tables: tableDiffs,
      views: viewDiffs,
      functions: functionDiffs,
      sequences: sequenceDiffs,
      summary,
    };
  }

  /**
   * Compare tables
   */
  private compareTables(sourceTables: TableSchema[], targetTables: TableSchema[]): TableDifference[] {
    const differences: TableDifference[] = [];
    const sourceMap = new Map(sourceTables.map((t) => [t.name, t]));
    const targetMap = new Map(targetTables.map((t) => [t.name, t]));
    const allTableNames = new Set([...sourceMap.keys(), ...targetMap.keys()]);

    for (const tableName of allTableNames) {
      const sourceTable = sourceMap.get(tableName);
      const targetTable = targetMap.get(tableName);

      if (sourceTable && !targetTable) {
        differences.push({
          name: tableName,
          type: 'added',
          source: sourceTable,
        });
      } else if (!sourceTable && targetTable) {
        differences.push({
          name: tableName,
          type: 'removed',
          target: targetTable,
        });
      } else if (sourceTable && targetTable) {
        const columnDiffs = this.compareColumns(sourceTable.columns, targetTable.columns);
        const constraintDiffs = this.compareConstraints(sourceTable.constraints, targetTable.constraints);
        const indexDiffs = this.compareIndexes(sourceTable.indexes, targetTable.indexes);
        const triggerDiffs = this.compareTriggers(sourceTable.triggers, targetTable.triggers);

        const hasChanges =
          columnDiffs.some((d) => d.type !== 'identical') ||
          constraintDiffs.some((d) => d.type !== 'identical') ||
          indexDiffs.some((d) => d.type !== 'identical') ||
          triggerDiffs.some((d) => d.type !== 'identical');

        differences.push({
          name: tableName,
          type: hasChanges ? 'modified' : 'identical',
          source: sourceTable,
          target: targetTable,
          columnDifferences: columnDiffs,
          constraintDifferences: constraintDiffs,
          indexDifferences: indexDiffs,
          triggerDifferences: triggerDiffs,
        });
      }
    }

    return differences;
  }

  /**
   * Compare columns
   */
  private compareColumns(sourceColumns: ColumnDefinition[], targetColumns: ColumnDefinition[]): ColumnDifference[] {
    const differences: ColumnDifference[] = [];
    const sourceMap = new Map(sourceColumns.map((c) => [c.name, c]));
    const targetMap = new Map(targetColumns.map((c) => [c.name, c]));
    const allColumnNames = new Set([...sourceMap.keys(), ...targetMap.keys()]);

    for (const columnName of allColumnNames) {
      const sourceColumn = sourceMap.get(columnName);
      const targetColumn = targetMap.get(columnName);

      if (sourceColumn && !targetColumn) {
        differences.push({
          name: columnName,
          type: 'added',
          sourceValue: sourceColumn,
        });
      } else if (!sourceColumn && targetColumn) {
        differences.push({
          name: columnName,
          type: 'removed',
          targetValue: targetColumn,
        });
      } else if (sourceColumn && targetColumn) {
        const changes = {
          dataType: sourceColumn.dataType !== targetColumn.dataType,
          isNullable: sourceColumn.isNullable !== targetColumn.isNullable,
          defaultValue: sourceColumn.defaultValue !== targetColumn.defaultValue,
          length: sourceColumn.characterMaximumLength !== targetColumn.characterMaximumLength,
          precision: sourceColumn.numericPrecision !== targetColumn.numericPrecision,
          scale: sourceColumn.numericScale !== targetColumn.numericScale,
        };

        const hasChanges = Object.values(changes).some((v) => v);

        differences.push({
          name: columnName,
          type: hasChanges ? 'modified' : 'identical',
          sourceValue: sourceColumn,
          targetValue: targetColumn,
          changes: hasChanges ? changes : undefined,
        });
      }
    }

    return differences;
  }

  /**
   * Compare constraints
   */
  private compareConstraints(source: ConstraintDefinition[], target: ConstraintDefinition[]): ObjectDifference[] {
    return this.compareArraysByName(source, target, 'constraint');
  }

  /**
   * Compare indexes
   */
  private compareIndexes(source: IndexDefinition[], target: IndexDefinition[]): ObjectDifference[] {
    return this.compareArraysByName(source, target, 'index');
  }

  /**
   * Compare triggers
   */
  private compareTriggers(source: TriggerDefinition[], target: TriggerDefinition[]): ObjectDifference[] {
    return this.compareArraysByName(source, target, 'trigger');
  }

  /**
   * Generic comparison for objects (views, functions, sequences)
   */
  private compareObjects(source: any[], target: any[], type: string): ObjectDifference[] {
    return this.compareArraysByName(source, target, type as any);
  }

  /**
   * Generic array comparison by name
   */
  private compareArraysByName(source: any[], target: any[], objectType: any): ObjectDifference[] {
    const differences: ObjectDifference[] = [];
    const sourceMap = new Map(source.map((item) => [item.name, item]));
    const targetMap = new Map(target.map((item) => [item.name, item]));
    const allNames = new Set([...sourceMap.keys(), ...targetMap.keys()]);

    for (const name of allNames) {
      const sourceItem = sourceMap.get(name);
      const targetItem = targetMap.get(name);

      if (sourceItem && !targetItem) {
        differences.push({
          name,
          objectType,
          type: 'added',
          sourceValue: sourceItem,
        });
      } else if (!sourceItem && targetItem) {
        differences.push({
          name,
          objectType,
          type: 'removed',
          targetValue: targetItem,
        });
      } else if (sourceItem && targetItem) {
        const sourceHash = hash(JSON.stringify(sourceItem));
        const targetHash = hash(JSON.stringify(targetItem));

        differences.push({
          name,
          objectType,
          type: sourceHash === targetHash ? 'identical' : 'modified',
          sourceValue: sourceItem,
          targetValue: targetItem,
          details: {
            sourceHash,
            targetHash,
          },
        });
      }
    }

    return differences;
  }
}

export const schemaComparator = new SchemaComparator();
export default schemaComparator;
