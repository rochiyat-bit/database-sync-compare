import { NextRequest } from 'next/server';
import { successResponse, errorResponse } from '@/lib/api-response';
import { syncExecuteSchema } from '@/lib/validation';
import { addSyncJob } from '@/lib/queue';
import SyncOperation from '@/models/SyncOperation';
import syncExecutor from '@/services/SyncExecutor';
import ComparisonJob from '@/models/ComparisonJob';
import ComparisonResult from '@/models/ComparisonResult';
import schemaComparator from '@/services/SchemaComparator';
import { v4 as uuidv4 } from 'uuid';

/**
 * POST /api/sync
 * Execute a sync operation
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    // Handle sync from comparison job
    if (body.comparisonJobId) {
      const job = await ComparisonJob.findByPk(body.comparisonJobId, {
        include: ['results'],
      });

      if (!job) {
        return errorResponse('Comparison job not found', 404);
      }

      // Generate sync scripts from comparison results
      const results = await ComparisonResult.findAll({
        where: { jobId: job.id },
      });

      // Reconstruct schema diff from results
      const schemaDiff: any = {
        tables: [],
        views: [],
        functions: [],
        sequences: [],
        summary: { added: 0, removed: 0, modified: 0, identical: 0 },
      };

      for (const result of results) {
        if (result.objectType === 'table') {
          schemaDiff.tables.push({
            name: result.objectName,
            type: result.differenceType,
            ...result.differences,
          });
        } else if (result.objectType === 'view') {
          schemaDiff.views.push({
            name: result.objectName,
            objectType: 'view',
            type: result.differenceType,
            ...result.differences,
          });
        }
        // Add other object types...
      }

      const scripts = syncExecutor.generateSchemaSyncScripts(schemaDiff, body.options?.direction || 'source_to_target');

      const operation = await SyncOperation.create({
        id: uuidv4(),
        comparisonResultId: null,
        sourceConnectionId: job.sourceConnectionId,
        targetConnectionId: job.targetConnectionId,
        syncDirection: body.options?.direction || 'source_to_target',
        sqlScript: scripts.map((s) => s.sql).join('\n\n'),
        dryRun: body.options?.dryRun || false,
      });

      // Add to queue
      await addSyncJob(
        {
          operationId: operation.id,
          connectionId: job.targetConnectionId,
          scripts,
          options: body.options || {},
        },
        operation.id
      );

      return successResponse(
        {
          id: operation.id,
          scriptsCount: scripts.length,
          dryRun: operation.dryRun,
        },
        'Sync operation started'
      );
    }

    // Handle manual sync with provided scripts
    const validated = syncExecuteSchema.parse(body);

    const operation = await SyncOperation.create({
      id: uuidv4(),
      sourceConnectionId: validated.sourceConnectionId,
      targetConnectionId: validated.targetConnectionId,
      syncDirection: validated.options.direction,
      sqlScript: validated.sqlScripts.join('\n\n'),
      dryRun: validated.options.dryRun || false,
    });

    const scripts = validated.sqlScripts.map((sql, index) => ({
      type: sql.toLowerCase().includes('create') || sql.toLowerCase().includes('alter') || sql.toLowerCase().includes('drop') ? 'DDL' as const : 'DML' as const,
      operation: sql.split(' ')[0].toUpperCase() as any,
      sql,
      order: index,
    }));

    await addSyncJob(
      {
        operationId: operation.id,
        connectionId: validated.targetConnectionId,
        scripts,
        options: validated.options,
      },
      operation.id
    );

    return successResponse(
      {
        id: operation.id,
        scriptsCount: scripts.length,
        dryRun: operation.dryRun,
      },
      'Sync operation started'
    );
  } catch (error) {
    return errorResponse(error);
  }
}
