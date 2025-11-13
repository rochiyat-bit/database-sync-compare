import { NextRequest } from 'next/server';
import { successResponse, errorResponse } from '@/lib/api-response';
import { connectionSchema, connectionQuerySchema } from '@/lib/validation';
import connectionManager from '@/services/ConnectionManager';
import Connection from '@/models/Connection';
import { Op } from 'sequelize';

/**
 * GET /api/connections
 * List all database connections with pagination and filtering
 */
export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const query = {
      page: parseInt(searchParams.get('page') || '1'),
      pageSize: parseInt(searchParams.get('pageSize') || '20'),
      environment: searchParams.get('environment') || undefined,
      search: searchParams.get('search') || undefined,
      sortBy: searchParams.get('sortBy') || 'createdAt',
      sortOrder: (searchParams.get('sortOrder') || 'DESC') as 'ASC' | 'DESC',
    };

    const validated = connectionQuerySchema.parse(query);

    const where: any = {};

    if (validated.environment) {
      where.environment = validated.environment;
    }

    if (validated.search) {
      where[Op.or] = [
        { name: { [Op.iLike]: `%${validated.search}%` } },
        { host: { [Op.iLike]: `%${validated.search}%` } },
        { database: { [Op.iLike]: `%${validated.search}%` } },
      ];
    }

    const { count, rows } = await Connection.findAndCountAll({
      where,
      limit: validated.pageSize,
      offset: (validated.page - 1) * validated.pageSize,
      order: [[validated.sortBy, validated.sortOrder]],
      attributes: { exclude: ['encryptedPassword'] }, // Don't send password
    });

    return successResponse({
      data: rows,
      total: count,
      page: validated.page,
      pageSize: validated.pageSize,
      totalPages: Math.ceil(count / validated.pageSize),
    });
  } catch (error) {
    return errorResponse(error);
  }
}

/**
 * POST /api/connections
 * Create a new database connection
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const validated = connectionSchema.parse(body);

    // TODO: Get user ID from session
    const userId = 'system'; // Placeholder

    const connection = await connectionManager.createConnection(validated, userId);

    return successResponse(
      {
        id: connection.id,
        name: connection.name,
        host: connection.host,
        port: connection.port,
        database: connection.database,
        environment: connection.environment,
      },
      'Connection created successfully'
    );
  } catch (error) {
    return errorResponse(error);
  }
}
