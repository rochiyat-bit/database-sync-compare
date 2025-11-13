import { NextRequest } from 'next/server';
import { successResponse, errorResponse } from '@/lib/api-response';
import { scheduledJobSchema } from '@/lib/validation';
import { addScheduledJob } from '@/lib/queue';
import ScheduledJob from '@/models/ScheduledJob';
import { validateCronExpression } from '@/lib/validation';
import { v4 as uuidv4 } from 'uuid';
import parser from 'cron-parser';

/**
 * POST /api/schedules
 * Create a new scheduled job
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const validated = scheduledJobSchema.parse(body);

    // Validate cron expression
    if (!validateCronExpression(validated.cronExpression)) {
      return errorResponse('Invalid cron expression', 400);
    }

    // Calculate next run time
    const interval = parser.parseExpression(validated.cronExpression);
    const nextRun = interval.next().toDate();

    // TODO: Get user ID from session
    const userId = 'system';

    const job = await ScheduledJob.create({
      id: uuidv4(),
      name: validated.name,
      sourceConnectionId: validated.sourceConnectionId,
      targetConnectionId: validated.targetConnectionId,
      cronExpression: validated.cronExpression,
      enabled: validated.enabled ?? true,
      comparisonOptions: validated.comparisonOptions,
      autoSync: validated.autoSync ?? false,
      autoSyncThreshold: validated.autoSyncThreshold ?? 10,
      notificationEmails: validated.notificationEmails ?? [],
      webhookUrl: validated.webhookUrl,
      nextRun,
      createdBy: userId,
    });

    // Add to queue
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

    return successResponse(job, 'Scheduled job created successfully');
  } catch (error) {
    return errorResponse(error);
  }
}

/**
 * GET /api/schedules
 * List all scheduled jobs
 */
export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const page = parseInt(searchParams.get('page') || '1');
    const pageSize = parseInt(searchParams.get('pageSize') || '20');
    const enabled = searchParams.get('enabled');

    const where: any = {};
    if (enabled !== null && enabled !== undefined) {
      where.enabled = enabled === 'true';
    }

    const { count, rows } = await ScheduledJob.findAndCountAll({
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
