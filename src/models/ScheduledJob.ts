import { DataTypes, Model, Optional } from 'sequelize';
import sequelize from '@/lib/database';
import { ComparisonOptions, JobStatus } from '@/types';
import Connection from './Connection';

interface ScheduledJobAttributes {
  id: string;
  name: string;
  sourceConnectionId: string;
  targetConnectionId: string;
  cronExpression: string;
  enabled: boolean;
  comparisonOptions: ComparisonOptions;
  autoSync: boolean;
  autoSyncThreshold: number;
  notificationEmails: string[];
  webhookUrl: string | null;
  lastRun: Date | null;
  nextRun: Date | null;
  lastStatus: JobStatus | null;
  createdBy: string | null;
  createdAt?: Date;
  updatedAt?: Date;
}

interface ScheduledJobCreationAttributes extends Optional<ScheduledJobAttributes, 'id' | 'enabled' | 'autoSync' | 'autoSyncThreshold' | 'notificationEmails' | 'webhookUrl' | 'lastRun' | 'nextRun' | 'lastStatus' | 'createdBy'> {}

class ScheduledJob extends Model<ScheduledJobAttributes, ScheduledJobCreationAttributes> implements ScheduledJobAttributes {
  declare id: string;
  declare name: string;
  declare sourceConnectionId: string;
  declare targetConnectionId: string;
  declare cronExpression: string;
  declare enabled: boolean;
  declare comparisonOptions: ComparisonOptions;
  declare autoSync: boolean;
  declare autoSyncThreshold: number;
  declare notificationEmails: string[];
  declare webhookUrl: string | null;
  declare lastRun: Date | null;
  declare nextRun: Date | null;
  declare lastStatus: JobStatus | null;
  declare createdBy: string | null;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
}

ScheduledJob.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    name: {
      type: DataTypes.STRING(255),
      allowNull: false,
      validate: {
        notEmpty: true,
      },
    },
    sourceConnectionId: {
      type: DataTypes.UUID,
      allowNull: false,
      references: {
        model: 'connections',
        key: 'id',
      },
      onDelete: 'CASCADE',
    },
    targetConnectionId: {
      type: DataTypes.UUID,
      allowNull: false,
      references: {
        model: 'connections',
        key: 'id',
      },
      onDelete: 'CASCADE',
    },
    cronExpression: {
      type: DataTypes.STRING(100),
      allowNull: false,
      validate: {
        notEmpty: true,
      },
    },
    enabled: {
      type: DataTypes.BOOLEAN,
      defaultValue: true,
    },
    comparisonOptions: {
      type: DataTypes.JSONB,
      allowNull: false,
      defaultValue: {},
    },
    autoSync: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    autoSyncThreshold: {
      type: DataTypes.INTEGER,
      defaultValue: 10,
      comment: 'Auto-sync if differences < this threshold',
    },
    notificationEmails: {
      type: DataTypes.ARRAY(DataTypes.STRING),
      defaultValue: [],
    },
    webhookUrl: {
      type: DataTypes.STRING(500),
      allowNull: true,
    },
    lastRun: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    nextRun: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    lastStatus: {
      type: DataTypes.ENUM('pending', 'active', 'completed', 'failed', 'delayed', 'paused'),
      allowNull: true,
    },
    createdBy: {
      type: DataTypes.UUID,
      allowNull: true,
    },
  },
  {
    sequelize,
    tableName: 'scheduled_jobs',
    timestamps: true,
    indexes: [
      {
        fields: ['source_connection_id'],
      },
      {
        fields: ['target_connection_id'],
      },
      {
        fields: ['enabled'],
      },
      {
        fields: ['next_run'],
      },
    ],
  }
);

// Associations
ScheduledJob.belongsTo(Connection, {
  foreignKey: 'sourceConnectionId',
  as: 'sourceConnection',
});

ScheduledJob.belongsTo(Connection, {
  foreignKey: 'targetConnectionId',
  as: 'targetConnection',
});

export default ScheduledJob;
