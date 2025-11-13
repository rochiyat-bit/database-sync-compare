# Database Sync & Compare

A comprehensive PostgreSQL database comparison and synchronization tool built with Next.js 14, TypeScript, and modern web technologies.

## Features

### Core Capabilities

- **Connection Management**: Manage multiple PostgreSQL database connections with encrypted credentials
- **Schema Comparison**: Deep comparison of database structures including:
  - Tables, columns, and data types
  - Primary keys, foreign keys, and constraints
  - Indexes (btree, gin, gist, etc.)
  - Views, functions, procedures, and sequences
  - Triggers and check constraints

- **Data Comparison**: Row-by-row data comparison with:
  - Configurable comparison strategies (primary key, unique columns, all columns)
  - Chunked processing for large datasets
  - Hash-based quick comparison
  - Detailed diff tracking

- **Sync Operations**: Execute database synchronization with:
  - Generated SQL scripts (DDL and DML)
  - Preview before execution
  - Transaction-based execution
  - Rollback capability
  - Dry-run mode

- **Background Jobs**: Asynchronous processing using Redis & BullMQ
- **Scheduling & Automation**: Cron-based automatic comparisons
- **Audit Logging**: Complete audit trail of all operations
- **Security**: Role-based access control, encrypted credentials

## Technology Stack

- **Frontend**: Next.js 14 (App Router), TypeScript, Tailwind CSS, shadcn/ui
- **Backend**: Next.js API Routes, Sequelize ORM
- **Database**: PostgreSQL (for metadata and target databases)
- **Cache & Queue**: Redis, BullMQ
- **Authentication**: NextAuth.js
- **Database Access**: node-postgres (pg)

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│                   Client Layer (Next.js)                │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐ │
│  │  Dashboard   │  │  Comparison  │  │    Sync      │ │
│  │     UI       │  │    Viewer    │  │   Manager    │ │
│  └──────────────┘  └──────────────┘  └──────────────┘ │
└─────────────────────────────────────────────────────────┘
                            │
                            ↓
┌─────────────────────────────────────────────────────────┐
│                  API Layer (Next.js API)                │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐ │
│  │ Connection   │  │  Comparison  │  │    Sync      │ │
│  │   Manager    │  │    Engine    │  │   Executor   │ │
│  └──────────────┘  └──────────────┘  └──────────────┘ │
└─────────────────────────────────────────────────────────┘
                            │
                ┌───────────┴───────────┐
                ↓                       ↓
┌──────────────────────────┐  ┌──────────────────────┐
│   Metadata Database      │  │   Job Queue (Redis)  │
│     (PostgreSQL)         │  │      + BullMQ        │
└──────────────────────────┘  └──────────────────────┘
```

## Quick Start

### Prerequisites

- Node.js 18+ and npm 9+
- PostgreSQL 12+
- Redis 6+
- Docker & Docker Compose (optional)

### Installation

1. **Clone the repository**
   ```bash
   git clone <repository-url>
   cd database-sync-compare
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Setup environment variables**
   ```bash
   cp .env.example .env
   ```

   Edit `.env` and configure:
   - Database credentials
   - Redis connection
   - Encryption keys (generate with `openssl rand -base64 32`)
   - NextAuth secret

4. **Setup metadata database**
   ```bash
   # Create PostgreSQL database
   createdb db_sync_metadata

   # Run migrations (in development, Sequelize will auto-sync)
   npm run db:migrate
   ```

5. **Start development server**
   ```bash
   # Terminal 1: Start Next.js app
   npm run dev

   # Terminal 2: Start background workers
   npm run worker
   ```

6. **Access the application**
   - Web UI: http://localhost:3000
   - API: http://localhost:3000/api

### Docker Deployment

The easiest way to run the application is using Docker Compose:

```bash
# Start all services
docker-compose up -d

# View logs
docker-compose logs -f

# Stop services
docker-compose down
```

This will start:
- PostgreSQL (metadata database) on port 5432
- Redis on port 6379
- Next.js application on port 3000
- Background workers

## API Documentation

### Connections

#### Create Connection
```http
POST /api/connections
Content-Type: application/json

{
  "name": "Production DB",
  "host": "localhost",
  "port": 5432,
  "database": "mydb",
  "username": "postgres",
  "password": "password",
  "environment": "prod",
  "sslEnabled": false
}
```

#### List Connections
```http
GET /api/connections?page=1&pageSize=20&environment=prod
```

#### Test Connection
```http
POST /api/connections/:id/test
```

### Comparisons

#### Start Comparison
```http
POST /api/compare
Content-Type: application/json

{
  "name": "Weekly Schema Check",
  "sourceConnectionId": "uuid",
  "targetConnectionId": "uuid",
  "comparisonType": "both",
  "config": {
    "type": "both",
    "tables": ["users", "orders"],
    "compareData": true,
    "chunkSize": 10000
  }
}
```

#### Get Comparison Results
```http
GET /api/compare/:jobId
```

### Sync Operations

#### Execute Sync
```http
POST /api/sync
Content-Type: application/json

{
  "comparisonJobId": "uuid",
  "options": {
    "direction": "source_to_target",
    "dryRun": false,
    "transactional": true,
    "generateRollback": true
  }
}
```

#### Get Sync Status
```http
GET /api/sync/:operationId
```

## Configuration

### Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `NODE_ENV` | Environment mode | `development` |
| `APP_URL` | Application URL | `http://localhost:3000` |
| `METADATA_DB_HOST` | Metadata database host | `localhost` |
| `METADATA_DB_PORT` | Metadata database port | `5432` |
| `METADATA_DB_NAME` | Metadata database name | `db_sync_metadata` |
| `REDIS_HOST` | Redis host | `localhost` |
| `REDIS_PORT` | Redis port | `6379` |
| `ENCRYPTION_KEY` | AES-256 encryption key | **Required** |
| `NEXTAUTH_SECRET` | NextAuth.js secret | **Required** |
| `JOB_CONCURRENCY` | Worker concurrency | `5` |
| `COMPARISON_CHUNK_SIZE` | Data comparison chunk size | `10000` |
| `MAX_PARALLEL_TABLES` | Max parallel table comparisons | `10` |

### Database Schema

The application uses the following main tables:

- **connections**: Database connection configurations
- **comparison_jobs**: Comparison job records
- **comparison_results**: Detailed comparison results
- **sync_operations**: Sync operation records
- **scheduled_jobs**: Scheduled comparison jobs
- **audit_logs**: Audit trail
- **users**: User accounts

## Development

### Project Structure

```
database-sync-compare/
├── src/
│   ├── app/                 # Next.js app directory
│   │   ├── api/            # API routes
│   │   ├── dashboard/      # Dashboard pages
│   │   └── globals.css     # Global styles
│   ├── components/          # React components
│   │   └── ui/             # shadcn/ui components
│   ├── lib/                 # Utilities & config
│   │   ├── database.ts     # Sequelize config
│   │   ├── encryption.ts   # Encryption utilities
│   │   ├── logger.ts       # Winston logger
│   │   ├── queue.ts        # BullMQ configuration
│   │   └── validation.ts   # Zod schemas
│   ├── models/              # Sequelize models
│   ├── services/            # Business logic
│   │   ├── ConnectionManager.ts
│   │   ├── SchemaComparator.ts
│   │   ├── DataComparator.ts
│   │   └── SyncExecutor.ts
│   ├── types/               # TypeScript types
│   └── workers/             # Background workers
├── public/                  # Static files
├── .env.example            # Environment template
├── docker-compose.yml      # Docker configuration
├── Dockerfile              # Docker build file
├── package.json            # Dependencies
└── tsconfig.json           # TypeScript config
```

### Running Tests

```bash
npm test
npm run test:coverage
```

### Type Checking

```bash
npm run type-check
```

### Linting

```bash
npm run lint
```

## Security Considerations

1. **Encrypted Credentials**: All database passwords are encrypted using AES-256
2. **Environment-based Safeguards**: Production databases require additional confirmation
3. **Role-Based Access**: Three roles: Admin, Operator, Viewer
4. **Audit Logging**: All operations are logged for compliance
5. **SQL Injection Prevention**: Parameterized queries throughout
6. **Rate Limiting**: API endpoints are rate-limited
7. **Security Headers**: Helmet.js security headers enabled

## Performance Optimization

- **Connection Pooling**: Configurable pool per database (max 10 connections)
- **Parallel Processing**: Multiple tables compared simultaneously
- **Chunked Processing**: Large datasets processed in configurable chunks
- **Caching**: Schema metadata cached with TTL
- **Background Jobs**: Heavy operations run asynchronously
- **Streaming**: Large result sets streamed to prevent memory issues

## Troubleshooting

### Connection Issues

```bash
# Test database connectivity
psql -h localhost -U postgres -d mydb

# Test Redis
redis-cli ping
```

### Worker Not Processing Jobs

```bash
# Check Redis connection
docker-compose logs redis

# Check worker logs
docker-compose logs worker

# Restart workers
docker-compose restart worker
```

### Database Migration Issues

```bash
# Reset database (development only!)
npm run db:reset
```

## Contributing

Contributions are welcome! Please:

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests
5. Submit a pull request

## License

MIT License - see LICENSE file for details

## Support

For issues and questions:
- GitHub Issues: [Create an issue](https://github.com/your-repo/issues)
- Documentation: [Full docs](https://docs.example.com)

## Roadmap

- [ ] Support for MySQL and other databases
- [ ] Advanced conflict resolution strategies
- [ ] Visual diff viewer with syntax highlighting
- [ ] Export comparison reports (PDF, Excel)
- [ ] Webhook integrations
- [ ] Slack/Teams notifications
- [ ] Multi-database sync (N-way sync)
- [ ] Schema versioning and history
- [ ] Performance benchmarking tools
- [ ] Web-based SQL editor

---

Built with ❤️ using Next.js, TypeScript, and PostgreSQL
