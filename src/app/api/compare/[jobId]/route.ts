import { NextRequest } from 'next/server';
import { successResponse, errorResponse, notFoundError } from '@/lib/api-response';
import ComparisonJob from '@/models/ComparisonJob';
import ComparisonResult from '@/models/ComparisonResult';

/**
 * GET /api/compare/:jobId
 * Get comparison job details and results
 */
export async function GET(request: NextRequest, { params }: { params: { jobId: string } }) {
  try {
    const job = await ComparisonJob.findByPk(params.jobId, {
      include: [
        { association: 'sourceConnection', attributes: ['id', 'name', 'host', 'database'] },
        { association: 'targetConnection', attributes: ['id', 'name', 'host', 'database'] },
        { association: 'results' },
      ],
    });

    if (!job) {
      return notFoundError('Comparison job');
    }

    return successResponse(job);
  } catch (error) {
    return errorResponse(error);
  }
}
