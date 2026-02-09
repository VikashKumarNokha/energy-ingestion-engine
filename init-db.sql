-- Database initialization script for high-scale energy ingestion

-- ============================================================================
-- OPERATIONAL STORE (HOT DATA) - Current Status
-- ============================================================================

-- Current state of meters (UPSERT strategy)
CREATE TABLE meter_status (
    meter_id VARCHAR(50) PRIMARY KEY,
    kwh_consumed_ac DECIMAL(10, 3) NOT NULL,
    voltage DECIMAL(6, 2) NOT NULL,
    last_update_timestamp TIMESTAMP NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_meter_status_last_update ON meter_status(last_update_timestamp DESC);

-- Current state of vehicles (UPSERT strategy)
CREATE TABLE vehicle_status (
    vehicle_id VARCHAR(50) PRIMARY KEY,
    soc DECIMAL(5, 2) NOT NULL CHECK (soc >= 0 AND soc <= 100),
    kwh_delivered_dc DECIMAL(10, 3) NOT NULL,
    battery_temp DECIMAL(5, 2) NOT NULL,
    last_update_timestamp TIMESTAMP NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_vehicle_status_last_update ON vehicle_status(last_update_timestamp DESC);
CREATE INDEX idx_vehicle_status_soc ON vehicle_status(soc);

-- ============================================================================
-- HISTORICAL STORE (COLD DATA) - Time-Series Telemetry
-- ============================================================================

-- Meter telemetry history (INSERT-only, partitioned by time)
CREATE TABLE meter_telemetry (
    id BIGSERIAL,
    meter_id VARCHAR(50) NOT NULL,
    kwh_consumed_ac DECIMAL(10, 3) NOT NULL,
    voltage DECIMAL(6, 2) NOT NULL,
    timestamp TIMESTAMP NOT NULL,
    ingestion_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id, timestamp)
) PARTITION BY RANGE (timestamp);

-- Create partitions for the current month and next month
CREATE TABLE meter_telemetry_2025_02 PARTITION OF meter_telemetry
    FOR VALUES FROM ('2025-02-01') TO ('2025-03-01');

CREATE TABLE meter_telemetry_2025_03 PARTITION OF meter_telemetry
    FOR VALUES FROM ('2025-03-01') TO ('2025-04-01');

-- Indexes on partitioned table
CREATE INDEX idx_meter_telemetry_meter_timestamp ON meter_telemetry(meter_id, timestamp DESC);
CREATE INDEX idx_meter_telemetry_timestamp ON meter_telemetry(timestamp DESC);

-- Vehicle telemetry history (INSERT-only, partitioned by time)
CREATE TABLE vehicle_telemetry (
    id BIGSERIAL,
    vehicle_id VARCHAR(50) NOT NULL,
    soc DECIMAL(5, 2) NOT NULL CHECK (soc >= 0 AND soc <= 100),
    kwh_delivered_dc DECIMAL(10, 3) NOT NULL,
    battery_temp DECIMAL(5, 2) NOT NULL,
    timestamp TIMESTAMP NOT NULL,
    ingestion_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id, timestamp)
) PARTITION BY RANGE (timestamp);

-- Create partitions for the current month and next month
CREATE TABLE vehicle_telemetry_2025_02 PARTITION OF vehicle_telemetry
    FOR VALUES FROM ('2025-02-01') TO ('2025-03-01');

CREATE TABLE vehicle_telemetry_2025_03 PARTITION OF vehicle_telemetry
    FOR VALUES FROM ('2025-03-01') TO ('2025-04-01');

-- Indexes on partitioned table
CREATE INDEX idx_vehicle_telemetry_vehicle_timestamp ON vehicle_telemetry(vehicle_id, timestamp DESC);
CREATE INDEX idx_vehicle_telemetry_timestamp ON vehicle_telemetry(timestamp DESC);

-- ============================================================================
-- MATERIALIZED VIEW FOR ANALYTICS (Pre-aggregated 24-hour summaries)
-- ============================================================================

-- This view dramatically improves analytical query performance
-- It's refreshed periodically (e.g., every 5 minutes) instead of scanning billions of rows
CREATE MATERIALIZED VIEW vehicle_24h_performance AS
SELECT 
    vt.vehicle_id,
    DATE_TRUNC('day', vt.timestamp) as performance_date,
    SUM(vt.kwh_delivered_dc) as total_kwh_delivered_dc,
    AVG(vt.battery_temp) as avg_battery_temp,
    COUNT(*) as reading_count,
    MIN(vt.timestamp) as first_reading,
    MAX(vt.timestamp) as last_reading
FROM vehicle_telemetry vt
WHERE vt.timestamp >= CURRENT_TIMESTAMP - INTERVAL '48 hours'
GROUP BY vt.vehicle_id, DATE_TRUNC('day', vt.timestamp);

CREATE UNIQUE INDEX idx_vehicle_24h_perf_unique ON vehicle_24h_performance(vehicle_id, performance_date);
CREATE INDEX idx_vehicle_24h_perf_date ON vehicle_24h_performance(performance_date DESC);

-- Materialized view for meter data
CREATE MATERIALIZED VIEW meter_24h_performance AS
SELECT 
    mt.meter_id,
    DATE_TRUNC('day', mt.timestamp) as performance_date,
    SUM(mt.kwh_consumed_ac) as total_kwh_consumed_ac,
    AVG(mt.voltage) as avg_voltage,
    COUNT(*) as reading_count,
    MIN(mt.timestamp) as first_reading,
    MAX(mt.timestamp) as last_reading
FROM meter_telemetry mt
WHERE mt.timestamp >= CURRENT_TIMESTAMP - INTERVAL '48 hours'
GROUP BY mt.meter_id, DATE_TRUNC('day', mt.timestamp);

CREATE UNIQUE INDEX idx_meter_24h_perf_unique ON meter_24h_performance(meter_id, performance_date);
CREATE INDEX idx_meter_24h_perf_date ON meter_24h_performance(performance_date DESC);

-- ============================================================================
-- CORRELATION TABLE (Maps vehicles to meters)
-- ============================================================================

CREATE TABLE vehicle_meter_correlation (
    vehicle_id VARCHAR(50) PRIMARY KEY,
    meter_id VARCHAR(50) NOT NULL,
    charging_station_id VARCHAR(50),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_correlation_meter ON vehicle_meter_correlation(meter_id);

-- ============================================================================
-- PERFORMANCE OPTIMIZATION FUNCTIONS
-- ============================================================================

-- Function to refresh materialized views (call this periodically via cron or app)
CREATE OR REPLACE FUNCTION refresh_performance_views()
RETURNS void AS $$
BEGIN
    REFRESH MATERIALIZED VIEW CONCURRENTLY vehicle_24h_performance;
    REFRESH MATERIALIZED VIEW CONCURRENTLY meter_24h_performance;
END;
$$ LANGUAGE plpgsql;

-- Function to create next month's partitions (run at start of each month)
CREATE OR REPLACE FUNCTION create_next_month_partitions()
RETURNS void AS $$
DECLARE
    next_month_start DATE;
    month_after_start DATE;
    partition_name_meter TEXT;
    partition_name_vehicle TEXT;
BEGIN
    next_month_start := DATE_TRUNC('month', CURRENT_DATE + INTERVAL '1 month');
    month_after_start := next_month_start + INTERVAL '1 month';
    
    partition_name_meter := 'meter_telemetry_' || TO_CHAR(next_month_start, 'YYYY_MM');
    partition_name_vehicle := 'vehicle_telemetry_' || TO_CHAR(next_month_start, 'YYYY_MM');
    
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS %I PARTITION OF meter_telemetry FOR VALUES FROM (%L) TO (%L)',
        partition_name_meter, next_month_start, month_after_start
    );
    
    EXECUTE format(
        'CREATE TABLE IF NOT EXISTS %I PARTITION OF vehicle_telemetry FOR VALUES FROM (%L) TO (%L)',
        partition_name_vehicle, next_month_start, month_after_start
    );
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- SAMPLE DATA FOR TESTING
-- ============================================================================

-- Insert sample vehicle-meter correlations
INSERT INTO vehicle_meter_correlation (vehicle_id, meter_id, charging_station_id) VALUES
('VEH001', 'MTR001', 'CS001'),
('VEH002', 'MTR002', 'CS002'),
('VEH003', 'MTR003', 'CS003');

-- Insert sample current status data
INSERT INTO meter_status (meter_id, kwh_consumed_ac, voltage, last_update_timestamp) VALUES
('MTR001', 150.5, 240.0, CURRENT_TIMESTAMP - INTERVAL '30 seconds'),
('MTR002', 200.3, 239.5, CURRENT_TIMESTAMP - INTERVAL '45 seconds'),
('MTR003', 180.7, 241.2, CURRENT_TIMESTAMP - INTERVAL '15 seconds');

INSERT INTO vehicle_status (vehicle_id, soc, kwh_delivered_dc, battery_temp, last_update_timestamp) VALUES
('VEH001', 85.5, 128.0, 32.5, CURRENT_TIMESTAMP - INTERVAL '30 seconds'),
('VEH002', 70.2, 170.5, 35.0, CURRENT_TIMESTAMP - INTERVAL '45 seconds'),
('VEH003', 92.8, 154.2, 31.8, CURRENT_TIMESTAMP - INTERVAL '15 seconds');

-- Insert sample historical data for the last 24 hours
DO $$
DECLARE
    i INTEGER;
    base_time TIMESTAMP;
BEGIN
    base_time := CURRENT_TIMESTAMP - INTERVAL '24 hours';
    
    FOR i IN 0..1439 LOOP -- 1440 minutes in 24 hours
        -- Meter telemetry
        INSERT INTO meter_telemetry (meter_id, kwh_consumed_ac, voltage, timestamp) VALUES
        ('MTR001', 0.1 + (RANDOM() * 0.05), 239 + (RANDOM() * 2), base_time + (i || ' minutes')::INTERVAL),
        ('MTR002', 0.12 + (RANDOM() * 0.05), 238 + (RANDOM() * 3), base_time + (i || ' minutes')::INTERVAL),
        ('MTR003', 0.11 + (RANDOM() * 0.05), 240 + (RANDOM() * 2), base_time + (i || ' minutes')::INTERVAL);
        
        -- Vehicle telemetry
        INSERT INTO vehicle_telemetry (vehicle_id, soc, kwh_delivered_dc, battery_temp, timestamp) VALUES
        ('VEH001', 50 + (i * 0.025), 0.085 + (RANDOM() * 0.04), 30 + (RANDOM() * 5), base_time + (i || ' minutes')::INTERVAL),
        ('VEH002', 40 + (i * 0.02), 0.10 + (RANDOM() * 0.04), 32 + (RANDOM() * 6), base_time + (i || ' minutes')::INTERVAL),
        ('VEH003', 60 + (i * 0.02), 0.093 + (RANDOM() * 0.04), 31 + (RANDOM() * 4), base_time + (i || ' minutes')::INTERVAL);
    END LOOP;
END $$;

-- Refresh the materialized views with sample data
SELECT refresh_performance_views();

-- ============================================================================
-- GRANT PERMISSIONS
-- ============================================================================

-- Grant necessary permissions to the application user
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO admin;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO admin;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO admin;
