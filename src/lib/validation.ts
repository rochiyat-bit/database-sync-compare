import { z } from 'zod';

// ============================================================================
// CONNECTION SCHEMAS
// ============================================================================

export const connectionSchema = z.object({
  name: z.string().min(1).max(255),
  host: z.string().min(1).max(255),
  port: z.number().int().min(1).max(65535),
  database: z.string().min(1).max(255),
  username: z.string().min(1).max(255),
  password: z.string().min(1),
  sslEnabled: z.boolean().optional().default(false),
  sslCertPath: z.string().max(500).optional().nullable(),
  connectionTimeout: z.number().int().min(1000).optional().default(30000),
  environment: z.enum(['dev', 'staging', 'prod']),
  tags: z.array(z.string()).optional().default([]),
});

export const connectionUpdateSchema = connectionSchema.partial();

export const connectionTestSchema = z.object({
  id: z.string().uuid(),
});

// ============================================================================
// COMPARISON SCHEMAS
// ============================================================================

export const comparisonOptionsSchema = z.object({
  type: z.enum(['schema', 'data', 'both']),
  tables: z.array(z.string()).optional(),
  excludeTables: z.array(z.string()).optional(),
  compareData: z.boolean().optional().default(true),
  dataComparisonKey: z.enum(['primary_key', 'unique_columns', 'all_columns']).optional().default('primary_key'),
  chunkSize: z.number().int().min(100).max(50000).optional().default(10000),
  maxRows: z.number().int().min(0).optional(),
});

export const comparisonJobSchema = z.object({
  name: z.string().min(1).max(255),
  sourceConnectionId: z.string().uuid(),
  targetConnectionId: z.string().uuid(),
  comparisonType: z.enum(['schema', 'data', 'both']),
  config: comparisonOptionsSchema,
});

// ============================================================================
// SYNC SCHEMAS
// ============================================================================

export const syncOptionsSchema = z.object({
  direction: z.enum(['source_to_target', 'target_to_source', 'bidirectional']),
  dryRun: z.boolean().optional().default(false),
  selectedTables: z.array(z.string()).optional(),
  excludeTables: z.array(z.string()).optional(),
  includeData: z.boolean().optional().default(true),
  transactional: z.boolean().optional().default(true),
  stopOnError: z.boolean().optional().default(true),
  generateRollback: z.boolean().optional().default(true),
});

export const syncExecuteSchema = z.object({
  comparisonJobId: z.string().uuid().optional(),
  sourceConnectionId: z.string().uuid(),
  targetConnectionId: z.string().uuid(),
  sqlScripts: z.array(z.string()).min(1),
  options: syncOptionsSchema,
});

export const syncRollbackSchema = z.object({
  operationId: z.string().uuid(),
});

// ============================================================================
// SCHEDULED JOB SCHEMAS
// ============================================================================

export const scheduledJobSchema = z.object({
  name: z.string().min(1).max(255),
  sourceConnectionId: z.string().uuid(),
  targetConnectionId: z.string().uuid(),
  cronExpression: z.string().min(1).max(100),
  enabled: z.boolean().optional().default(true),
  comparisonOptions: comparisonOptionsSchema,
  autoSync: z.boolean().optional().default(false),
  autoSyncThreshold: z.number().int().min(0).optional().default(10),
  notificationEmails: z.array(z.string().email()).optional().default([]),
  webhookUrl: z.string().url().optional().nullable(),
});

export const scheduledJobUpdateSchema = scheduledJobSchema.partial();

// ============================================================================
// PAGINATION SCHEMAS
// ============================================================================

export const paginationSchema = z.object({
  page: z.number().int().min(1).optional().default(1),
  pageSize: z.number().int().min(1).max(100).optional().default(20),
  sortBy: z.string().optional(),
  sortOrder: z.enum(['ASC', 'DESC']).optional().default('DESC'),
});

// ============================================================================
// QUERY SCHEMAS
// ============================================================================

export const connectionQuerySchema = paginationSchema.extend({
  environment: z.enum(['dev', 'staging', 'prod']).optional(),
  search: z.string().optional(),
});

export const comparisonJobQuerySchema = paginationSchema.extend({
  status: z.enum(['pending', 'active', 'completed', 'failed', 'delayed', 'paused']).optional(),
  sourceConnectionId: z.string().uuid().optional(),
  targetConnectionId: z.string().uuid().optional(),
});

export const auditLogQuerySchema = paginationSchema.extend({
  userId: z.string().uuid().optional(),
  action: z.string().optional(),
  resourceType: z.string().optional(),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
});

// ============================================================================
// EXPORT SCHEMAS
// ============================================================================

export const exportSchema = z.object({
  format: z.enum(['json', 'csv', 'sql']),
  includeData: z.boolean().optional().default(true),
});

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

export function validateCronExpression(expression: string): boolean {
  // Basic cron expression validation (5 or 6 fields)
  const parts = expression.trim().split(/\s+/);
  if (parts.length < 5 || parts.length > 6) {
    return false;
  }

  const validPart = (part: string, min: number, max: number): boolean => {
    if (part === '*') return true;
    if (part.includes('/')) {
      const [range, step] = part.split('/');
      return validPart(range, min, max) && !isNaN(parseInt(step));
    }
    if (part.includes('-')) {
      const [start, end] = part.split('-').map(Number);
      return start >= min && end <= max && start <= end;
    }
    if (part.includes(',')) {
      return part.split(',').every(p => validPart(p, min, max));
    }
    const num = parseInt(part);
    return num >= min && num <= max;
  };

  const ranges = [
    [0, 59],    // minute
    [0, 23],    // hour
    [1, 31],    // day
    [1, 12],    // month
    [0, 6],     // day of week
  ];

  for (let i = 0; i < Math.min(parts.length, 5); i++) {
    if (!validPart(parts[i], ranges[i][0], ranges[i][1])) {
      return false;
    }
  }

  return true;
}

export type ConnectionInput = z.infer<typeof connectionSchema>;
export type ConnectionUpdateInput = z.infer<typeof connectionUpdateSchema>;
export type ComparisonJobInput = z.infer<typeof comparisonJobSchema>;
export type SyncExecuteInput = z.infer<typeof syncExecuteSchema>;
export type ScheduledJobInput = z.infer<typeof scheduledJobSchema>;
export type PaginationInput = z.infer<typeof paginationSchema>;
