# System Architecture

## High-Level Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                        Device Layer                              │
│  ┌──────────────┐              ┌──────────────┐                 │
│  │ Smart Meters │              │  EV Vehicles │                 │
│  │  (10,000+)   │              │  (10,000+)   │                 │
│  └──────┬───────┘              └──────┬───────┘                 │
│         │ 60s heartbeat               │ 60s heartbeat           │
└─────────┼─────────────────────────────┼─────────────────────────┘
          │                             │
          ▼                             ▼
┌─────────────────────────────────────────────────────────────────┐
│                    NestJS Application Layer                      │
│  ┌──────────────────────────────────────────────────────────┐   │
│  │              Ingestion Controller                         │   │
│  │  POST /v1/ingest/meter    POST /v1/ingest/vehicle       │   │
│  │  POST /v1/ingest/meter/batch  POST /v1/ingest/vehicle/batch│ │
│  └───────────────────┬──────────────────────────────────────┘   │
│                      │                                           │
│  ┌───────────────────▼──────────────────────────────────────┐   │
│  │              Ingestion Service                            │   │
│  │  - Validates telemetry data                              │   │
│  │  - Implements dual-path persistence                      │   │
│  │  - Handles batch operations                              │   │
│  └───────────────────┬──────────────────────────────────────┘   │
│                      │                                           │
└──────────────────────┼───────────────────────────────────────────┘
                       │
                       ▼
┌─────────────────────────────────────────────────────────────────┐
│                    PostgreSQL Database Layer                     │
│                                                                  │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │              HOT DATA (Operational Store)               │    │
│  │  ┌──────────────┐          ┌──────────────┐            │    │
│  │  │meter_status  │          │vehicle_status│            │    │
│  │  │  UPSERT      │          │   UPSERT     │            │    │
│  │  └──────────────┘          └──────────────┘            │    │
│  │  - Fast current state queries (PK lookups)              │    │
│  │  - Updated atomically with each reading                │    │
│  └─────────────────────────────────────────────────────────┘    │
│                                                                  │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │              COLD DATA (Historical Store)               │    │
│  │  ┌──────────────┐          ┌──────────────┐            │    │
│  │  │meter_telemetry          │vehicle_telemetry          │    │
│  │  │  INSERT-ONLY │          │ INSERT-ONLY  │            │    │
│  │  │ [PARTITIONED]│          │[PARTITIONED] │            │    │
│  │  └──────────────┘          └──────────────┘            │    │
│  │  - Append-only audit trail                             │    │
│  │  - Partitioned by month for efficient queries          │    │
│  │  - Billions of rows optimized with indexes             │    │
│  └─────────────────────────────────────────────────────────┘    │
│                                                                  │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │           ANALYTICS LAYER (Materialized Views)          │    │
│  │  ┌──────────────┐          ┌──────────────┐            │    │
│  │  │vehicle_24h   │          │  meter_24h   │            │    │
│  │  │_performance  │          │ _performance │            │    │
│  │  └──────────────┘          └──────────────┘            │    │
│  │  - Pre-aggregated 24-hour summaries                    │    │
│  │  - Refreshed every 5 minutes                           │    │
│  │  - Indexed for instant analytics queries               │    │
│  └─────────────────────────────────────────────────────────┘    │
│                                                                  │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │                  CORRELATION TABLE                      │    │
│  │  ┌──────────────────────────────────┐                  │    │
│  │  │ vehicle_meter_correlation        │                  │    │
│  │  │ VEH001 → MTR001                  │                  │    │
│  │  └──────────────────────────────────┘                  │    │
│  │  - Maps vehicles to their associated meters            │    │
│  │  - Enables correlated analytics                        │    │
│  └─────────────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────────────┘
                       ▲
                       │
┌──────────────────────┴───────────────────────────────────────────┐
│                    NestJS Application Layer                      │
│  ┌──────────────────────────────────────────────────────────┐   │
│  │              Analytics Controller                         │   │
│  │  GET /v1/analytics/performance/:vehicleId               │   │
│  │  POST /v1/analytics/refresh-views                       │   │
│  └───────────────────┬──────────────────────────────────────┘   │
│                      │                                           │
│  ┌───────────────────▼──────────────────────────────────────┐   │
│  │              Analytics Service                            │   │
│  │  - Queries materialized views for fast analytics        │   │
│  │  - Correlates vehicle and meter data                    │   │
│  │  - Calculates efficiency ratios                         │   │
│  │  - Determines health status                             │   │
│  └──────────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────┘
```

## Data Flow Diagram

### Ingestion Flow (Per-Minute Heartbeat)

```
Smart Meter                                    Database
────────────                                  ─────────
  │                                              
  │ {"meterId": "MTR001",                       
  │  "kwhConsumedAc": 0.15,                     
  │  "voltage": 240.0,                          
  │  "timestamp": "..."}                        
  │                                              
  └──────────────────────┐                      
                         ▼                      
                    ┌─────────┐                 
                    │Validate │                 
                    │  DTO    │                 
                    └────┬────┘                 
                         │                      
            ┌────────────┴────────────┐         
            ▼                         ▼         
      ┌──────────┐              ┌──────────┐   
      │  INSERT  │              │  UPSERT  │   
      │   into   │              │   into   │   
      │  meter_  │              │  meter_  │   
      │telemetry │              │  status  │   
      │(HISTORY) │              │ (CURRENT)│   
      └──────────┘              └──────────┘   
                                                 
       Append-only                Atomic update
       audit trail                latest state
```

### Analytics Query Flow

```
Client Request
──────────────
  │
  │ GET /v1/analytics/performance/VEH001
  │
  └──────────────────────┐
                         ▼
                  ┌──────────────┐
                  │ Get Vehicle- │
                  │   Meter      │
                  │ Correlation  │
                  └──────┬───────┘
                         │
                         │ VEH001 → MTR001
                         │
                         ▼
          ┌──────────────────────────────┐
          │  Query Materialized Views    │
          │  (Pre-aggregated 24h data)   │
          └──────┬───────────────────────┘
                 │
    ┌────────────┼────────────┐
    ▼            ▼            ▼
┌────────┐  ┌────────┐  ┌──────────┐
│Vehicle │  │ Meter  │  │Calculate │
│24h Data│  │24h Data│  │Efficiency│
└────────┘  └────────┘  └──────────┘
                │
                ▼
         ┌──────────────┐
         │ DC / AC = η  │
         │ Determine    │
         │ Status       │
         └──────┬───────┘
                │
                ▼
         ┌──────────────┐
         │   Return     │
         │   Response   │
         └──────────────┘

Response Time: ~15ms (vs ~2,500ms without optimization)
```

## Partition Strategy

```
meter_telemetry (parent table)
│
├── meter_telemetry_2025_01 (Jan 2025)
├── meter_telemetry_2025_02 (Feb 2025)  ← Current partition
├── meter_telemetry_2025_03 (Mar 2025)
└── ... (auto-created monthly)

Query: WHERE timestamp >= '2025-02-01' AND timestamp < '2025-02-15'
       └─> Only scans meter_telemetry_2025_02 (partition pruning)
```

## Scaling Considerations

### Horizontal Scaling
```
                     Load Balancer
                          │
        ┌─────────────────┼─────────────────┐
        ▼                 ▼                 ▼
   NestJS App 1     NestJS App 2     NestJS App 3
        │                 │                 │
        └─────────────────┼─────────────────┘
                          │
                    ┌─────▼─────┐
                    │PostgreSQL │
                    │  Primary  │
                    └─────┬─────┘
                          │
                ┌─────────┴─────────┐
                ▼                   ▼
          Read Replica 1      Read Replica 2
          (Analytics)         (Analytics)
```

### Write vs Read Optimization

**Writes (Ingestion)**:
- Route to primary database
- Use batch operations
- Connection pooling (20 connections)
- Transaction batching

**Reads (Analytics)**:
- Route to read replicas
- Use materialized views
- Index optimization
- Query result caching

## Performance Characteristics

| Operation | Complexity | Time |
|-----------|-----------|------|
| Single INSERT | O(log n) | ~5ms |
| Batch INSERT (100) | O(n log n) | ~50ms |
| Current Status Query | O(1) | ~2ms |
| 24h Analytics (materialized) | O(1) | ~15ms |
| 24h Analytics (direct) | O(n) | ~2,500ms |
| Partition Pruning Query | O(log n) | ~80ms |

## Monitoring Points

```
Application Metrics
├── Request Rate (req/s)
├── Response Time (p50, p95, p99)
├── Error Rate
└── Active Connections

Database Metrics
├── Connection Pool Usage
├── Query Execution Time
├── Cache Hit Ratio
├── Partition Sizes
├── Materialized View Refresh Time
└── Transaction Rate

Infrastructure Metrics
├── CPU Utilization
├── Memory Usage
├── Disk I/O
├── Network Throughput
└── Disk Space
```
