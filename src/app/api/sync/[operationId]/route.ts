import { NextRequest } from 'next/server';
import { successResponse, errorResponse, notFoundError } from '@/lib/api-response';
import SyncOperation from '@/models/SyncOperation';

/**
 * GET /api/sync/:operationId
 * Get sync operation status and details
 */
export async function GET(request: NextRequest, { params }: { params: { operationId: string } }) {
  try {
    const operation = await SyncOperation.findByPk(params.operationId, {
      include: [
        { association: 'sourceConnection', attributes: ['id', 'name', 'host', 'database'] },
        { association: 'targetConnection', attributes: ['id', 'name', 'host', 'database'] },
      ],
    });

    if (!operation) {
      return notFoundError('Sync operation');
    }

    return successResponse(operation);
  } catch (error) {
    return errorResponse(error);
  }
}
