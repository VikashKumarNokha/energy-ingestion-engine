import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { VehicleMeterCorrelation } from '../entities/vehicle-meter-correlation.entity';
import { VehiclePerformanceDto } from '../dto/vehicle-performance.dto';

@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name);

  constructor(
    @InjectRepository(VehicleMeterCorrelation)
    private readonly correlationRepository: Repository<VehicleMeterCorrelation>,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Get 24-hour performance analytics for a vehicle
   * Uses materialized views to avoid full table scans
   * This query is optimized to handle billions of rows efficiently
   */
  async getVehiclePerformance(
    vehicleId: string,
  ): Promise<VehiclePerformanceDto> {
    // First, get the vehicle-meter correlation
    const correlation = await this.correlationRepository.findOne({
      where: { vehicleId },
    });

    if (!correlation) {
      throw new NotFoundException(
        `No correlation found for vehicle ${vehicleId}`,
      );
    }

    const meterId = correlation.meterId;

    // Use materialized views for fast analytics
    // This avoids scanning the entire historical telemetry tables
    const query = `
      WITH vehicle_perf AS (
        SELECT 
          vehicle_id,
          total_kwh_delivered_dc,
          avg_battery_temp,
          reading_count,
          first_reading,
          last_reading
        FROM vehicle_24h_performance
        WHERE vehicle_id = $1
          AND performance_date = CURRENT_DATE
      ),
      meter_perf AS (
        SELECT 
          meter_id,
          total_kwh_consumed_ac,
          reading_count
        FROM meter_24h_performance
        WHERE meter_id = $2
          AND performance_date = CURRENT_DATE
      )
      SELECT 
        v.vehicle_id,
        m.meter_id,
        COALESCE(m.total_kwh_consumed_ac, 0) as total_kwh_consumed_ac,
        COALESCE(v.total_kwh_delivered_dc, 0) as total_kwh_delivered_dc,
        CASE 
          WHEN COALESCE(m.total_kwh_consumed_ac, 0) > 0 
          THEN COALESCE(v.total_kwh_delivered_dc, 0) / m.total_kwh_consumed_ac
          ELSE 0
        END as efficiency_ratio,
        COALESCE(v.avg_battery_temp, 0) as avg_battery_temp,
        COALESCE(v.reading_count, 0) as reading_count,
        v.first_reading as period_start,
        v.last_reading as period_end
      FROM vehicle_perf v
      CROSS JOIN meter_perf m
    `;

    const result = await this.dataSource.query(query, [vehicleId, meterId]);

    if (!result || result.length === 0) {
      // If no data in materialized view, fall back to direct query
      // This happens when materialized view hasn't been refreshed yet
      return this.getVehiclePerformanceDirect(vehicleId, meterId);
    }

    const data = result[0];

    // Determine efficiency status
    const efficiencyRatio = parseFloat(data.efficiency_ratio);
    let status: 'HEALTHY' | 'WARNING' | 'CRITICAL';

    if (efficiencyRatio >= 0.85) {
      status = 'HEALTHY';
    } else if (efficiencyRatio >= 0.75) {
      status = 'WARNING';
    } else {
      status = 'CRITICAL';
    }

    return {
      vehicleId: data.vehicle_id,
      meterId: data.meter_id,
      totalKwhConsumedAc: parseFloat(data.total_kwh_consumed_ac),
      totalKwhDeliveredDc: parseFloat(data.total_kwh_delivered_dc),
      efficiencyRatio: efficiencyRatio,
      avgBatteryTemp: parseFloat(data.avg_battery_temp),
      readingCount: parseInt(data.reading_count),
      periodStart: data.period_start,
      periodEnd: data.period_end,
      status,
    };
  }

  /**
   * Direct query fallback when materialized view is not available
   * Still uses indexes to optimize performance
   */
  private async getVehiclePerformanceDirect(
    vehicleId: string,
    meterId: string,
  ): Promise<VehiclePerformanceDto> {
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

    // Query vehicle data - uses index on (vehicle_id, timestamp)
    const vehicleQuery = `
      SELECT 
        SUM(kwh_delivered_dc) as total_kwh_delivered_dc,
        AVG(battery_temp) as avg_battery_temp,
        COUNT(*) as reading_count,
        MIN(timestamp) as period_start,
        MAX(timestamp) as period_end
      FROM vehicle_telemetry
      WHERE vehicle_id = $1
        AND timestamp >= $2
    `;

    const vehicleData = await this.dataSource.query(vehicleQuery, [
      vehicleId,
      twentyFourHoursAgo,
    ]);

    // Query meter data - uses index on (meter_id, timestamp)
    const meterQuery = `
      SELECT 
        SUM(kwh_consumed_ac) as total_kwh_consumed_ac
      FROM meter_telemetry
      WHERE meter_id = $1
        AND timestamp >= $2
    `;

    const meterData = await this.dataSource.query(meterQuery, [
      meterId,
      twentyFourHoursAgo,
    ]);

    const totalKwhConsumedAc = parseFloat(
      meterData[0]?.total_kwh_consumed_ac || 0,
    );
    const totalKwhDeliveredDc = parseFloat(
      vehicleData[0]?.total_kwh_delivered_dc || 0,
    );

    const efficiencyRatio =
      totalKwhConsumedAc > 0 ? totalKwhDeliveredDc / totalKwhConsumedAc : 0;

    let status: 'HEALTHY' | 'WARNING' | 'CRITICAL';
    if (efficiencyRatio >= 0.85) {
      status = 'HEALTHY';
    } else if (efficiencyRatio >= 0.75) {
      status = 'WARNING';
    } else {
      status = 'CRITICAL';
    }

    return {
      vehicleId,
      meterId,
      totalKwhConsumedAc,
      totalKwhDeliveredDc,
      efficiencyRatio,
      avgBatteryTemp: parseFloat(vehicleData[0]?.avg_battery_temp || 0),
      readingCount: parseInt(vehicleData[0]?.reading_count || 0),
      periodStart: vehicleData[0]?.period_start || new Date(),
      periodEnd: vehicleData[0]?.period_end || new Date(),
      status,
    };
  }

  /**
   * Refresh materialized views
   * Should be called periodically (e.g., every 5 minutes via cron)
   */
  async refreshPerformanceViews(): Promise<void> {
    this.logger.log('Refreshing materialized views...');

    try {
      await this.dataSource.query(
        'REFRESH MATERIALIZED VIEW CONCURRENTLY vehicle_24h_performance',
      );
      await this.dataSource.query(
        'REFRESH MATERIALIZED VIEW CONCURRENTLY meter_24h_performance',
      );

      this.logger.log('Materialized views refreshed successfully');
    } catch (error) {
      this.logger.error(
        `Failed to refresh materialized views: ${error.message}`,
        error.stack,
      );
      throw error;
    }
  }
}
