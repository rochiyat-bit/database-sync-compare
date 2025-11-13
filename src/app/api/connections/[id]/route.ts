import { NextRequest } from 'next/server';
import { successResponse, errorResponse, notFoundError } from '@/lib/api-response';
import { connectionUpdateSchema } from '@/lib/validation';
import connectionManager from '@/services/ConnectionManager';
import Connection from '@/models/Connection';

/**
 * GET /api/connections/:id
 * Get a specific connection
 */
export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const connection = await Connection.findByPk(params.id, {
      attributes: { exclude: ['encryptedPassword'] },
    });

    if (!connection) {
      return notFoundError('Connection');
    }

    return successResponse(connection);
  } catch (error) {
    return errorResponse(error);
  }
}

/**
 * PUT /api/connections/:id
 * Update a connection
 */
export async function PUT(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const body = await request.json();
    const validated = connectionUpdateSchema.parse(body);

    const connection = await connectionManager.updateConnection(params.id, validated);

    return successResponse(
      {
        id: connection.id,
        name: connection.name,
        host: connection.host,
        port: connection.port,
        database: connection.database,
        environment: connection.environment,
      },
      'Connection updated successfully'
    );
  } catch (error) {
    return errorResponse(error);
  }
}

/**
 * DELETE /api/connections/:id
 * Delete a connection
 */
export async function DELETE(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    await connectionManager.deleteConnection(params.id);
    return successResponse(null, 'Connection deleted successfully');
  } catch (error) {
    return errorResponse(error);
  }
}
