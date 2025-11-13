import { DataTypes, Model, Optional } from 'sequelize';
import sequelize from '@/lib/database';
import { SyncDirection, SyncStatus } from '@/types';
import ComparisonResult from './ComparisonResult';
import Connection from './Connection';

interface SyncOperationAttributes {
  id: string;
  comparisonResultId: string | null;
  sourceConnectionId: string;
  targetConnectionId: string;
  syncDirection: SyncDirection;
  sqlScript: string;
  executed: boolean;
  executionStatus: string | null;
  executionError: string | null;
  executedBy: string | null;
  executedAt: Date | null;
  rowsAffected: number | null;
  rollbackScript: string | null;
  dryRun: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

interface SyncOperationCreationAttributes extends Optional<SyncOperationAttributes, 'id' | 'comparisonResultId' | 'executed' | 'executionStatus' | 'executionError' | 'executedBy' | 'executedAt' | 'rowsAffected' | 'rollbackScript' | 'dryRun'> {}

class SyncOperation extends Model<SyncOperationAttributes, SyncOperationCreationAttributes> implements SyncOperationAttributes {
  declare id: string;
  declare comparisonResultId: string | null;
  declare sourceConnectionId: string;
  declare targetConnectionId: string;
  declare syncDirection: SyncDirection;
  declare sqlScript: string;
  declare executed: boolean;
  declare executionStatus: string | null;
  declare executionError: string | null;
  declare executedBy: string | null;
  declare executedAt: Date | null;
  declare rowsAffected: number | null;
  declare rollbackScript: string | null;
  declare dryRun: boolean;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
}

SyncOperation.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    comparisonResultId: {
      type: DataTypes.UUID,
      allowNull: true,
      references: {
        model: 'comparison_results',
        key: 'id',
      },
      onDelete: 'SET NULL',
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
    syncDirection: {
      type: DataTypes.ENUM('source_to_target', 'target_to_source', 'bidirectional'),
      allowNull: false,
      defaultValue: 'source_to_target',
    },
    sqlScript: {
      type: DataTypes.TEXT,
      allowNull: false,
    },
    executed: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    executionStatus: {
      type: DataTypes.STRING(50),
      allowNull: true,
    },
    executionError: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    executedBy: {
      type: DataTypes.UUID,
      allowNull: true,
    },
    executedAt: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    rowsAffected: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    rollbackScript: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    dryRun: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
  },
  {
    sequelize,
    tableName: 'sync_operations',
    timestamps: true,
    indexes: [
      {
        fields: ['comparison_result_id'],
      },
      {
        fields: ['source_connection_id'],
      },
      {
        fields: ['target_connection_id'],
      },
      {
        fields: ['executed'],
      },
      {
        fields: ['executed_at'],
      },
    ],
  }
);

// Associations
SyncOperation.belongsTo(ComparisonResult, {
  foreignKey: 'comparisonResultId',
  as: 'comparisonResult',
});

SyncOperation.belongsTo(Connection, {
  foreignKey: 'sourceConnectionId',
  as: 'sourceConnection',
});

SyncOperation.belongsTo(Connection, {
  foreignKey: 'targetConnectionId',
  as: 'targetConnection',
});

export default SyncOperation;
