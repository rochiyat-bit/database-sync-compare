import { DataTypes, Model, Optional } from 'sequelize';
import sequelize from '@/lib/database';
import { ObjectType, DifferenceType } from '@/types';
import ComparisonJob from './ComparisonJob';

interface ComparisonResultAttributes {
  id: string;
  jobId: string;
  objectType: ObjectType;
  objectName: string;
  differenceType: DifferenceType;
  differences: any;
  sourceHash: string | null;
  targetHash: string | null;
  createdAt?: Date;
  updatedAt?: Date;
}

interface ComparisonResultCreationAttributes extends Optional<ComparisonResultAttributes, 'id' | 'sourceHash' | 'targetHash'> {}

class ComparisonResult extends Model<ComparisonResultAttributes, ComparisonResultCreationAttributes> implements ComparisonResultAttributes {
  declare id: string;
  declare jobId: string;
  declare objectType: ObjectType;
  declare objectName: string;
  declare differenceType: DifferenceType;
  declare differences: any;
  declare sourceHash: string | null;
  declare targetHash: string | null;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
}

ComparisonResult.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    jobId: {
      type: DataTypes.UUID,
      allowNull: false,
      references: {
        model: 'comparison_jobs',
        key: 'id',
      },
      onDelete: 'CASCADE',
    },
    objectType: {
      type: DataTypes.ENUM('table', 'column', 'constraint', 'index', 'view', 'function', 'sequence', 'trigger'),
      allowNull: false,
    },
    objectName: {
      type: DataTypes.STRING(255),
      allowNull: false,
    },
    differenceType: {
      type: DataTypes.ENUM('added', 'removed', 'modified', 'identical'),
      allowNull: false,
    },
    differences: {
      type: DataTypes.JSONB,
      allowNull: false,
      defaultValue: {},
    },
    sourceHash: {
      type: DataTypes.STRING(64),
      allowNull: true,
      comment: 'MD5/SHA256 hash of source object',
    },
    targetHash: {
      type: DataTypes.STRING(64),
      allowNull: true,
      comment: 'MD5/SHA256 hash of target object',
    },
  },
  {
    sequelize,
    tableName: 'comparison_results',
    timestamps: true,
    indexes: [
      {
        fields: ['job_id'],
      },
      {
        fields: ['object_type'],
      },
      {
        fields: ['difference_type'],
      },
      {
        fields: ['object_name'],
      },
    ],
  }
);

// Associations
ComparisonResult.belongsTo(ComparisonJob, {
  foreignKey: 'jobId',
  as: 'job',
});

ComparisonJob.hasMany(ComparisonResult, {
  foreignKey: 'jobId',
  as: 'results',
});

export default ComparisonResult;
