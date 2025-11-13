import { DataTypes, Model, Optional } from 'sequelize';
import sequelize from '@/lib/database';
import { Environment } from '@/types';

interface ConnectionAttributes {
  id: string;
  name: string;
  host: string;
  port: number;
  database: string;
  username: string;
  encryptedPassword: string;
  sslEnabled: boolean;
  sslCertPath: string | null;
  connectionTimeout: number;
  environment: Environment;
  tags: string[];
  createdBy: string | null;
  createdAt?: Date;
  updatedAt?: Date;
}

interface ConnectionCreationAttributes extends Optional<ConnectionAttributes, 'id' | 'sslEnabled' | 'sslCertPath' | 'connectionTimeout' | 'tags' | 'createdBy'> {}

class Connection extends Model<ConnectionAttributes, ConnectionCreationAttributes> implements ConnectionAttributes {
  declare id: string;
  declare name: string;
  declare host: string;
  declare port: number;
  declare database: string;
  declare username: string;
  declare encryptedPassword: string;
  declare sslEnabled: boolean;
  declare sslCertPath: string | null;
  declare connectionTimeout: number;
  declare environment: Environment;
  declare tags: string[];
  declare createdBy: string | null;
  declare readonly createdAt: Date;
  declare readonly updatedAt: Date;
}

Connection.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    name: {
      type: DataTypes.STRING(255),
      allowNull: false,
      unique: true,
      validate: {
        notEmpty: true,
        len: [1, 255],
      },
    },
    host: {
      type: DataTypes.STRING(255),
      allowNull: false,
      validate: {
        notEmpty: true,
      },
    },
    port: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 5432,
      validate: {
        min: 1,
        max: 65535,
      },
    },
    database: {
      type: DataTypes.STRING(255),
      allowNull: false,
      validate: {
        notEmpty: true,
      },
    },
    username: {
      type: DataTypes.STRING(255),
      allowNull: false,
      validate: {
        notEmpty: true,
      },
    },
    encryptedPassword: {
      type: DataTypes.TEXT,
      allowNull: false,
    },
    sslEnabled: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    sslCertPath: {
      type: DataTypes.STRING(500),
      allowNull: true,
    },
    connectionTimeout: {
      type: DataTypes.INTEGER,
      defaultValue: 30000,
      validate: {
        min: 1000,
      },
    },
    environment: {
      type: DataTypes.ENUM('dev', 'staging', 'prod'),
      allowNull: false,
      defaultValue: 'dev',
    },
    tags: {
      type: DataTypes.ARRAY(DataTypes.STRING),
      defaultValue: [],
    },
    createdBy: {
      type: DataTypes.UUID,
      allowNull: true,
    },
  },
  {
    sequelize,
    tableName: 'connections',
    timestamps: true,
    indexes: [
      {
        fields: ['environment'],
      },
      {
        fields: ['created_by'],
      },
    ],
  }
);

export default Connection;
