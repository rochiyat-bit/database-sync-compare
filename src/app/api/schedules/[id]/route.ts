import { NextRequest } from 'next/server';
import { successResponse, errorResponse, notFoundError } from '@/lib/api-response';
import { scheduledJobUpdateSchema } from '@/lib/validation';
import { removeScheduledJob, addScheduledJob } from '@/lib/queue';
import ScheduledJob from '@/models/ScheduledJob';
import parser from 'cron-parser';

/**
 * GET /api/schedules/:id
 * Get a scheduled job
 */
export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const job = await ScheduledJob.findByPk(params.id, {
      include: [
        { association: 'sourceConnection', attributes: ['id', 'name', 'host', 'database'] },
        { association: 'targetConnection', attributes: ['id', 'name', 'host', 'database'] },
      ],
    });

    if (!job) {
      return notFoundError('Scheduled job');
    }

    return successResponse(job);
  } catch (error) {
    return errorResponse(error);
  }
}

/**
 * PUT /api/schedules/:id
 * Update a scheduled job
 */
export async function PUT(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const body = await request.json();
    const validated = scheduledJobUpdateSchema.parse(body);

    const job = await ScheduledJob.findByPk(params.id);
    if (!job) {
      return notFoundError('Scheduled job');
    }

    // Update next run if cron changed
    if (validated.cronExpression && validated.cronExpression !== job.cronExpression) {
      const interval = parser.parseExpression(validated.cronExpression);
      validated.nextRun = interval.next().toDate() as any;
    }

    await job.update(validated);

    // Update queue
    await removeScheduledJob(job.id);
    if (job.enabled) {
      await addScheduledJob(
        {
          scheduledJobId: job.id,
          sourceConnectionId: job.sourceConnectionId,
          targetConnectionId: job.targetConnectionId,
          comparisonOptions: job.comparisonOptions,
        },
        job.cronExpression,
        job.id
      );
    }

    return successResponse(job, 'Scheduled job updated successfully');
  } catch (error) {
    return errorResponse(error);
  }
}

/**
 * DELETE /api/schedules/:id
 * Delete a scheduled job
 */
export async function DELETE(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const job = await ScheduledJob.findByPk(params.id);
    if (!job) {
      return notFoundError('Scheduled job');
    }

    // Remove from queue
    await removeScheduledJob(job.id);

    await job.destroy();

    return successResponse(null, 'Scheduled job deleted successfully');
  } catch (error) {
    return errorResponse(error);
  }
}
