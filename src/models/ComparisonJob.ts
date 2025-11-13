import { DataTypes, Model, Optional } from 'sequelize';
import sequelize from '@/lib/database';
import { ComparisonType, JobStatus, ComparisonOptions } from '@/types';
import Connection from './Connection';

interface ComparisonJobAttributes {
  id: string;
  name: string;
  sourceConnectionId: string;
  targetConnectionId: string;
  comparisonType: ComparisonType;
  status: JobStatus;
  config: ComparisonOptions;
  progress: number;
  startedAt: Date | null;
  completedAt: Date | null;
  duration: number | null;
  error: string | null;
  createdBy: string | null;
  createdAt?: Date;
  updatedAt?: Date;
}

interface ComparisonJobCreationAttributes extends Optional<ComparisonJobAttributes, 'id' | 'status' | 'progress' | 'startedAt' | 'completedAt' | 'duration' | 'error' | 'createdBy'> {}

class ComparisonJob extends Model<ComparisonJobAttributes, ComparisonJobCreationAttributes> implements ComparisonJobAttributes {
  declare id: string;
  declare name: string;
  declare sourceConnectionId: string;
  declare targetConnectionId: string;
  declare comparisonType: ComparisonType;
  declare status: JobStatus;
  declare config: ComparisonOptions;
  declare progress: number;
  declare startedAt: Date | null;
  declare completedAt: Date | null;
  declare duration: number | null;
  declare error: string | null;
  declare createdBy: string | null;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
}

ComparisonJob.init(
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
    comparisonType: {
      type: DataTypes.ENUM('schema', 'data', 'both'),
      allowNull: false,
      defaultValue: 'both',
    },
    status: {
      type: DataTypes.ENUM('pending', 'active', 'completed', 'failed', 'delayed', 'paused'),
      allowNull: false,
      defaultValue: 'pending',
    },
    config: {
      type: DataTypes.JSONB,
      allowNull: false,
      defaultValue: {},
    },
    progress: {
      type: DataTypes.FLOAT,
      defaultValue: 0,
      validate: {
        min: 0,
        max: 100,
      },
    },
    startedAt: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    completedAt: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    duration: {
      type: DataTypes.INTEGER,
      allowNull: true,
      comment: 'Duration in milliseconds',
    },
    error: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    createdBy: {
      type: DataTypes.UUID,
      allowNull: true,
    },
  },
  {
    sequelize,
    tableName: 'comparison_jobs',
    timestamps: true,
    indexes: [
      {
        fields: ['source_connection_id'],
      },
      {
        fields: ['target_connection_id'],
      },
      {
        fields: ['status'],
      },
      {
        fields: ['created_at'],
      },
    ],
  }
);

// Associations
ComparisonJob.belongsTo(Connection, {
  foreignKey: 'sourceConnectionId',
  as: 'sourceConnection',
});

ComparisonJob.belongsTo(Connection, {
  foreignKey: 'targetConnectionId',
  as: 'targetConnection',
});

export default ComparisonJob;
