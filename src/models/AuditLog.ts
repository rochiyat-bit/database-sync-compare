import { DataTypes, Model, Optional } from 'sequelize';
import sequelize from '@/lib/database';
import { AuditAction } from '@/types';

interface AuditLogAttributes {
  id: string;
  userId: string;
  action: AuditAction;
  resourceType: string;
  resourceId: string;
  details: Record<string, any>;
  ipAddress: string;
  createdAt?: Date;
}

interface AuditLogCreationAttributes extends Optional<AuditLogAttributes, 'id'> {}

class AuditLog extends Model<AuditLogAttributes, AuditLogCreationAttributes> implements AuditLogAttributes {
  declare id: string;
  declare userId: string;
  declare action: AuditAction;
  declare resourceType: string;
  declare resourceId: string;
  declare details: Record<string, any>;
  declare ipAddress: string;
  declare readonly createdAt: Date;
}

AuditLog.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    userId: {
      type: DataTypes.UUID,
      allowNull: false,
    },
    action: {
      type: DataTypes.ENUM(
        'connection_created',
        'connection_updated',
        'connection_deleted',
        'connection_tested',
        'comparison_started',
        'comparison_completed',
        'sync_executed',
        'sync_rolled_back',
        'schedule_created',
        'schedule_updated',
        'schedule_deleted'
      ),
      allowNull: false,
    },
    resourceType: {
      type: DataTypes.STRING(100),
      allowNull: false,
    },
    resourceId: {
      type: DataTypes.UUID,
      allowNull: false,
    },
    details: {
      type: DataTypes.JSONB,
      allowNull: false,
      defaultValue: {},
    },
    ipAddress: {
      type: DataTypes.STRING(45),
      allowNull: false,
      validate: {
        isIP: true,
      },
    },
  },
  {
    sequelize,
    tableName: 'audit_logs',
    timestamps: true,
    updatedAt: false,
    indexes: [
      {
        fields: ['user_id'],
      },
      {
        fields: ['action'],
      },
      {
        fields: ['resource_type', 'resource_id'],
      },
      {
        fields: ['created_at'],
      },
    ],
  }
);

export default AuditLog;
