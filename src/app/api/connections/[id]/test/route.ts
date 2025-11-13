import { NextRequest } from 'next/server';
import { successResponse, errorResponse } from '@/lib/api-response';
import connectionManager from '@/services/ConnectionManager';

/**
 * POST /api/connections/:id/test
 * Test a database connection
 */
export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const result = await connectionManager.testConnection(params.id);
    return successResponse(result);
  } catch (error) {
    return errorResponse(error);
  }
}
