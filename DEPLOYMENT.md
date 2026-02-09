# Deployment Guide

## Local Development Setup

### Prerequisites
- Docker Desktop (or Docker Engine + Docker Compose)
- Node.js 20+ (for local development without Docker)
- Git

### Quick Start

1. **Clone the repository**
```bash
git clone <repository-url>
cd energy-ingestion-engine
```

2. **Start with Docker Compose**
```bash
# Start all services (PostgreSQL + Application)
docker-compose up -d

# View logs
docker-compose logs -f

# Check service status
docker-compose ps
```

3. **Verify deployment**
```bash
# Run the test script
./test-api.sh

# Or manually check
curl http://localhost:3000/v1/analytics/performance/VEH001
```

4. **Access the application**
- API: http://localhost:3000
- Swagger Documentation: http://localhost:3000/api
- PostgreSQL: localhost:5432 (user: admin, password: admin123)

### Local Development (without Docker)

1. **Start PostgreSQL**
```bash
docker-compose up -d postgres
```

2. **Install dependencies**
```bash
npm install
```

3. **Run the application**
```bash
# Development mode with hot reload
npm run start:dev

# Production mode
npm run build
npm run start:prod
```

## Production Deployment

### Environment Variables

Create a `.env.production` file:

```bash
NODE_ENV=production
PORT=3000

# Database Configuration
DB_HOST=your-postgres-host
DB_PORT=5432
DB_USERNAME=your-db-user
DB_PASSWORD=your-secure-password
DB_NAME=energy_ingestion
DB_SYNCHRONIZE=false
DB_LOGGING=false

# Performance Tuning
DB_POOL_SIZE=50
DB_CONNECTION_TIMEOUT=30000
```

### Docker Deployment

1. **Build the Docker image**
```bash
docker build -t energy-ingestion-engine:latest .
```

2. **Run with production config**
```bash
docker run -d \
  --name energy-ingestion-app \
  -p 3000:3000 \
  --env-file .env.production \
  energy-ingestion-engine:latest
```

### Kubernetes Deployment

#### 1. Create ConfigMap
```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: energy-ingestion-config
data:
  DB_HOST: "postgres-service"
  DB_PORT: "5432"
  DB_NAME: "energy_ingestion"
  DB_POOL_SIZE: "50"
```

#### 2. Create Secret
```yaml
apiVersion: v1
kind: Secret
metadata:
  name: energy-ingestion-secret
type: Opaque
stringData:
  DB_USERNAME: "admin"
  DB_PASSWORD: "your-secure-password"
```

#### 3. Create Deployment
```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: energy-ingestion-app
spec:
  replicas: 3
  selector:
    matchLabels:
      app: energy-ingestion
  template:
    metadata:
      labels:
        app: energy-ingestion
    spec:
      containers:
      - name: app
        image: energy-ingestion-engine:latest
        ports:
        - containerPort: 3000
        envFrom:
        - configMapRef:
            name: energy-ingestion-config
        - secretRef:
            name: energy-ingestion-secret
        resources:
          requests:
            memory: "256Mi"
            cpu: "250m"
          limits:
            memory: "512Mi"
            cpu: "500m"
        livenessProbe:
          httpGet:
            path: /
            port: 3000
          initialDelaySeconds: 30
          periodSeconds: 10
        readinessProbe:
          httpGet:
            path: /
            port: 3000
          initialDelaySeconds: 5
          periodSeconds: 5
```

#### 4. Create Service
```yaml
apiVersion: v1
kind: Service
metadata:
  name: energy-ingestion-service
spec:
  selector:
    app: energy-ingestion
  ports:
  - protocol: TCP
    port: 80
    targetPort: 3000
  type: LoadBalancer
```

### AWS Deployment (ECS)

#### 1. Push to ECR
```bash
# Authenticate with ECR
aws ecr get-login-password --region us-east-1 | docker login --username AWS --password-stdin <account-id>.dkr.ecr.us-east-1.amazonaws.com

# Build and tag
docker build -t energy-ingestion-engine .
docker tag energy-ingestion-engine:latest <account-id>.dkr.ecr.us-east-1.amazonaws.com/energy-ingestion-engine:latest

# Push
docker push <account-id>.dkr.ecr.us-east-1.amazonaws.com/energy-ingestion-engine:latest
```

#### 2. Create Task Definition
```json
{
  "family": "energy-ingestion-task",
  "networkMode": "awsvpc",
  "requiresCompatibilities": ["FARGATE"],
  "cpu": "512",
  "memory": "1024",
  "containerDefinitions": [
    {
      "name": "energy-ingestion-app",
      "image": "<account-id>.dkr.ecr.us-east-1.amazonaws.com/energy-ingestion-engine:latest",
      "portMappings": [
        {
          "containerPort": 3000,
          "protocol": "tcp"
        }
      ],
      "environment": [
        {
          "name": "NODE_ENV",
          "value": "production"
        },
        {
          "name": "DB_HOST",
          "value": "your-rds-endpoint"
        }
      ],
      "secrets": [
        {
          "name": "DB_PASSWORD",
          "valueFrom": "arn:aws:secretsmanager:us-east-1:account-id:secret:db-password"
        }
      ],
      "logConfiguration": {
        "logDriver": "awslogs",
        "options": {
          "awslogs-group": "/ecs/energy-ingestion",
          "awslogs-region": "us-east-1",
          "awslogs-stream-prefix": "ecs"
        }
      }
    }
  ]
}
```

#### 3. Create ECS Service
```bash
aws ecs create-service \
  --cluster energy-ingestion-cluster \
  --service-name energy-ingestion-service \
  --task-definition energy-ingestion-task \
  --desired-count 3 \
  --launch-type FARGATE \
  --network-configuration "awsvpcConfiguration={subnets=[subnet-xxx],securityGroups=[sg-xxx],assignPublicIp=ENABLED}" \
  --load-balancers "targetGroupArn=arn:aws:elasticloadbalancing:...,containerName=energy-ingestion-app,containerPort=3000"
```

## Database Setup

### PostgreSQL Configuration (Production)

Recommended settings for RDS or self-hosted PostgreSQL:

```sql
-- Connection settings
max_connections = 200

-- Memory settings
shared_buffers = 4GB  -- 25% of total RAM
effective_cache_size = 12GB  -- 75% of total RAM
work_mem = 16MB
maintenance_work_mem = 1GB

-- Write-ahead log
wal_buffers = 16MB
max_wal_size = 4GB
checkpoint_completion_target = 0.9

-- Query planner
random_page_cost = 1.1
effective_io_concurrency = 200
```

### Backup Strategy

```bash
# Daily backup
pg_dump -h localhost -U admin -d energy_ingestion -F c -f backup_$(date +%Y%m%d).dump

# Restore
pg_restore -h localhost -U admin -d energy_ingestion backup_20250209.dump

# Automated backup with retention
0 2 * * * /usr/bin/pg_dump -h localhost -U admin -d energy_ingestion -F c -f /backups/energy_$(date +\%Y\%m\%d).dump && find /backups -name "energy_*.dump" -mtime +30 -delete
```

### Monitoring

1. **Database Size**
```sql
SELECT 
  schemaname,
  tablename,
  pg_size_pretty(pg_total_relation_size(schemaname||'.'||tablename)) AS size
FROM pg_tables
WHERE schemaname = 'public'
ORDER BY pg_total_relation_size(schemaname||'.'||tablename) DESC;
```

2. **Active Connections**
```sql
SELECT count(*) FROM pg_stat_activity;
```

3. **Long Running Queries**
```sql
SELECT pid, now() - query_start AS duration, query 
FROM pg_stat_activity 
WHERE state = 'active' 
  AND now() - query_start > interval '5 minutes';
```

## Scaling Considerations

### Horizontal Scaling

1. **Application Layer**
   - Deploy multiple instances behind a load balancer
   - Use sticky sessions for WebSocket connections (if added)
   - Share session state via Redis (if needed)

2. **Database Layer**
   - Set up read replicas for analytics queries
   - Use connection pooling (PgBouncer)
   - Implement query result caching

### Vertical Scaling

1. **Database**
   - Scale up instance size for PostgreSQL
   - Increase connection pool size
   - Add more CPU/RAM as needed

2. **Application**
   - Increase container resources
   - Tune Node.js heap size: `NODE_OPTIONS=--max-old-space-size=4096`

## Maintenance

### Partition Management

Create a cron job to create partitions monthly:

```bash
# Add to crontab
0 0 1 * * psql -h localhost -U admin -d energy_ingestion -c "SELECT create_next_month_partitions();"
```

### Materialized View Refresh

```bash
# Refresh every 5 minutes
*/5 * * * * curl -X POST http://localhost:3000/v1/analytics/refresh-views
```

### Database Maintenance

```bash
# Weekly vacuum
0 3 * * 0 psql -h localhost -U admin -d energy_ingestion -c "VACUUM ANALYZE;"

# Monthly reindex
0 4 1 * * psql -h localhost -U admin -d energy_ingestion -c "REINDEX DATABASE energy_ingestion;"
```

## Troubleshooting

### Application won't start

1. Check logs:
```bash
docker-compose logs app
```

2. Verify database connection:
```bash
docker-compose exec postgres psql -U admin -d energy_ingestion -c "SELECT 1;"
```

### Slow queries

1. Enable query logging:
```bash
# In PostgreSQL config
log_min_duration_statement = 1000  # Log queries > 1s
```

2. Analyze slow query:
```sql
EXPLAIN ANALYZE SELECT ...;
```

### High memory usage

1. Check connection pool:
```sql
SELECT count(*) FROM pg_stat_activity;
```

2. Reduce pool size in application config
3. Implement connection pooling with PgBouncer

## Security Checklist

- [ ] Change default database passwords
- [ ] Enable SSL/TLS for database connections
- [ ] Implement API authentication (JWT)
- [ ] Add rate limiting
- [ ] Enable CORS only for specific domains
- [ ] Use secrets manager for sensitive data
- [ ] Regular security updates
- [ ] Database encryption at rest
- [ ] Network security groups/firewall rules
- [ ] Regular backup testing
