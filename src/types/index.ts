// ============================================================================
// DATABASE TYPES
// ============================================================================

export type Environment = 'dev' | 'staging' | 'prod';

export interface ConnectionConfig {
  id?: string;
  name: string;
  host: string;
  port: number;
  database: string;
  username: string;
  password: string;
  sslEnabled?: boolean;
  sslCertPath?: string;
  connectionTimeout?: number;
  environment: Environment;
  tags?: string[];
  createdBy?: string;
}

export interface ConnectionTestResult {
  success: boolean;
  message: string;
  latency?: number;
  serverVersion?: string;
}

// ============================================================================
// SCHEMA TYPES
// ============================================================================

export interface ColumnDefinition {
  name: string;
  dataType: string;
  isNullable: boolean;
  defaultValue: string | null;
  characterMaximumLength: number | null;
  numericPrecision: number | null;
  numericScale: number | null;
  isIdentity: boolean;
  identityGeneration: string | null;
}

export interface ConstraintDefinition {
  name: string;
  type: 'PRIMARY KEY' | 'FOREIGN KEY' | 'UNIQUE' | 'CHECK';
  columns: string[];
  referencedTable?: string;
  referencedColumns?: string[];
  updateRule?: string;
  deleteRule?: string;
  checkClause?: string;
}

export interface IndexDefinition {
  name: string;
  columns: string[];
  isUnique: boolean;
  indexType: string; // btree, hash, gin, gist, etc.
  definition: string;
}

export interface TriggerDefinition {
  name: string;
  timing: 'BEFORE' | 'AFTER' | 'INSTEAD OF';
  event: 'INSERT' | 'UPDATE' | 'DELETE';
  definition: string;
}

export interface TableSchema {
  name: string;
  schema: string;
  columns: ColumnDefinition[];
  constraints: ConstraintDefinition[];
  indexes: IndexDefinition[];
  triggers: TriggerDefinition[];
}

export interface ViewDefinition {
  name: string;
  schema: string;
  definition: string;
}

export interface FunctionDefinition {
  name: string;
  schema: string;
  language: string;
  returnType: string;
  arguments: string;
  definition: string;
}

export interface SequenceDefinition {
  name: string;
  schema: string;
  dataType: string;
  startValue: string;
  incrementBy: string;
  minValue: string;
  maxValue: string;
  cacheSize: string;
}

export interface DatabaseSchema {
  tables: TableSchema[];
  views: ViewDefinition[];
  functions: FunctionDefinition[];
  sequences: SequenceDefinition[];
}

// ============================================================================
// COMPARISON TYPES
// ============================================================================

export type DifferenceType = 'added' | 'removed' | 'modified' | 'identical';
export type ObjectType = 'table' | 'column' | 'constraint' | 'index' | 'view' | 'function' | 'sequence' | 'trigger';
export type ComparisonType = 'schema' | 'data' | 'both';

export interface ColumnDifference {
  name: string;
  type: DifferenceType;
  sourceValue?: ColumnDefinition;
  targetValue?: ColumnDefinition;
  changes?: {
    dataType?: boolean;
    isNullable?: boolean;
    defaultValue?: boolean;
    length?: boolean;
    precision?: boolean;
    scale?: boolean;
  };
}

export interface TableDifference {
  name: string;
  type: DifferenceType;
  source?: TableSchema;
  target?: TableSchema;
  columnDifferences?: ColumnDifference[];
  constraintDifferences?: ObjectDifference[];
  indexDifferences?: ObjectDifference[];
  triggerDifferences?: ObjectDifference[];
}

export interface ObjectDifference {
  name: string;
  objectType: ObjectType;
  type: DifferenceType;
  sourceValue?: any;
  targetValue?: any;
  details?: Record<string, any>;
}

export interface SchemaDiff {
  tables: TableDifference[];
  views: ObjectDifference[];
  functions: ObjectDifference[];
  sequences: ObjectDifference[];
  summary: {
    added: number;
    removed: number;
    modified: number;
    identical: number;
  };
}

// ============================================================================
// DATA COMPARISON TYPES
// ============================================================================

export interface RowDifference {
  primaryKey: Record<string, any>;
  type: 'missing_in_target' | 'missing_in_source' | 'modified';
  sourceRow?: Record<string, any>;
  targetRow?: Record<string, any>;
  modifiedColumns?: string[];
}

export interface DataDiff {
  tableName: string;
  differences: RowDifference[];
  summary: {
    missingInTarget: number;
    missingInSource: number;
    modified: number;
    identical: number;
    totalCompared: number;
  };
}

export interface ComparisonOptions {
  type: ComparisonType;
  tables?: string[];
  excludeTables?: string[];
  compareData?: boolean;
  dataComparisonKey?: 'primary_key' | 'unique_columns' | 'all_columns';
  chunkSize?: number;
  maxRows?: number;
}

// ============================================================================
// SYNC TYPES
// ============================================================================

export type SyncDirection = 'source_to_target' | 'target_to_source' | 'bidirectional';
export type SyncStatus = 'pending' | 'running' | 'completed' | 'failed' | 'rolled_back';

export interface SyncScript {
  type: 'DDL' | 'DML';
  operation: 'CREATE' | 'ALTER' | 'DROP' | 'INSERT' | 'UPDATE' | 'DELETE';
  sql: string;
  tableName?: string;
  affectedRows?: number;
  order: number;
}

export interface SyncOptions {
  direction: SyncDirection;
  dryRun?: boolean;
  selectedTables?: string[];
  excludeTables?: string[];
  includeData?: boolean;
  transactional?: boolean;
  stopOnError?: boolean;
  generateRollback?: boolean;
}

export interface SyncResult {
  success: boolean;
  status: SyncStatus;
  scriptsExecuted: number;
  rowsAffected: number;
  duration: number;
  errors?: SyncError[];
  rollbackScript?: string;
}

export interface SyncError {
  script: string;
  error: string;
  timestamp: Date;
}

// ============================================================================
// JOB TYPES
// ============================================================================

export type JobStatus = 'pending' | 'active' | 'completed' | 'failed' | 'delayed' | 'paused';

export interface ComparisonJob {
  id: string;
  name: string;
  sourceConnectionId: string;
  targetConnectionId: string;
  comparisonType: ComparisonType;
  status: JobStatus;
  config: ComparisonOptions;
  progress?: number;
  startedAt?: Date;
  completedAt?: Date;
  duration?: number;
  error?: string;
}

export interface SyncOperation {
  id: string;
  comparisonJobId?: string;
  sourceConnectionId: string;
  targetConnectionId: string;
  syncDirection: SyncDirection;
  scripts: SyncScript[];
  status: SyncStatus;
  executed: boolean;
  executionStatus?: string;
  executionError?: string;
  executedBy?: string;
  executedAt?: Date;
  rowsAffected?: number;
  rollbackScript?: string;
}

export interface ScheduledJob {
  id: string;
  name: string;
  sourceConnectionId: string;
  targetConnectionId: string;
  cronExpression: string;
  enabled: boolean;
  comparisonOptions: ComparisonOptions;
  autoSync?: boolean;
  autoSyncThreshold?: number;
  notificationEmails?: string[];
  webhookUrl?: string;
  lastRun?: Date;
  nextRun?: Date;
  lastStatus?: JobStatus;
}

// ============================================================================
// AUDIT TYPES
// ============================================================================

export type AuditAction =
  | 'connection_created'
  | 'connection_updated'
  | 'connection_deleted'
  | 'connection_tested'
  | 'comparison_started'
  | 'comparison_completed'
  | 'sync_executed'
  | 'sync_rolled_back'
  | 'schedule_created'
  | 'schedule_updated'
  | 'schedule_deleted';

export interface AuditLog {
  id: string;
  userId: string;
  action: AuditAction;
  resourceType: string;
  resourceId: string;
  details: Record<string, any>;
  ipAddress: string;
  createdAt: Date;
}

// ============================================================================
// USER & AUTH TYPES
// ============================================================================

export type UserRole = 'admin' | 'operator' | 'viewer';

export interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  createdAt: Date;
  updatedAt: Date;
}

export interface Session {
  user: User;
  expires: string;
}

// ============================================================================
// API RESPONSE TYPES
// ============================================================================

export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

// ============================================================================
// NOTIFICATION TYPES
// ============================================================================

export interface Notification {
  type: 'success' | 'error' | 'warning' | 'info';
  title: string;
  message: string;
  timestamp: Date;
}
