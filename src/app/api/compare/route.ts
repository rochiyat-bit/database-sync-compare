import { NextRequest } from 'next/server';
import { successResponse, errorResponse } from '@/lib/api-response';
import { comparisonJobSchema } from '@/lib/validation';
import { addComparisonJob } from '@/lib/queue';
import ComparisonJob from '@/models/ComparisonJob';
import { v4 as uuidv4 } from 'uuid';

/**
 * POST /api/compare
 * Start a new comparison job
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const validated = comparisonJobSchema.parse(body);

    // TODO: Get user ID from session
    const userId = 'system';

    // Create job record
    const job = await ComparisonJob.create({
      id: uuidv4(),
      name: validated.name,
      sourceConnectionId: validated.sourceConnectionId,
      targetConnectionId: validated.targetConnectionId,
      comparisonType: validated.comparisonType,
      status: 'pending',
      config: validated.config,
      createdBy: userId,
    });

    // Add to queue
    await addComparisonJob(
      {
        jobId: job.id,
        sourceConnectionId: validated.sourceConnectionId,
        targetConnectionId: validated.targetConnectionId,
        comparisonType: validated.comparisonType,
        config: validated.config,
      },
      job.id
    );

    return successResponse(
      {
        id: job.id,
        name: job.name,
        status: job.status,
      },
      'Comparison job started'
    );
  } catch (error) {
    return errorResponse(error);
  }
}

/**
 * GET /api/compare
 * List comparison jobs
 */
export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const page = parseInt(searchParams.get('page') || '1');
    const pageSize = parseInt(searchParams.get('pageSize') || '20');
    const status = searchParams.get('status');

    const where: any = {};
    if (status) {
      where.status = status;
    }

    const { count, rows } = await ComparisonJob.findAndCountAll({
      where,
      limit: pageSize,
      offset: (page - 1) * pageSize,
      order: [['createdAt', 'DESC']],
      include: [
        { association: 'sourceConnection', attributes: ['id', 'name', 'host', 'database'] },
        { association: 'targetConnection', attributes: ['id', 'name', 'host', 'database'] },
      ],
    });

    return successResponse({
      data: rows,
      total: count,
      page,
      pageSize,
      totalPages: Math.ceil(count / pageSize),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
