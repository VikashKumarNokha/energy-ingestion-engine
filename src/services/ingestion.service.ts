import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { MeterStatus } from '../entities/meter-status.entity';
import { VehicleStatus } from '../entities/vehicle-status.entity';
import { MeterTelemetry } from '../entities/meter-telemetry.entity';
import { VehicleTelemetry } from '../entities/vehicle-telemetry.entity';
import { MeterTelemetryDto } from '../dto/meter-telemetry.dto';
import { VehicleTelemetryDto } from '../dto/vehicle-telemetry.dto';

@Injectable()
export class IngestionService {
  private readonly logger = new Logger(IngestionService.name);

  constructor(
    @InjectRepository(MeterStatus)
    private readonly meterStatusRepository: Repository<MeterStatus>,
    @InjectRepository(VehicleStatus)
    private readonly vehicleStatusRepository: Repository<VehicleStatus>,
    @InjectRepository(MeterTelemetry)
    private readonly meterTelemetryRepository: Repository<MeterTelemetry>,
    @InjectRepository(VehicleTelemetry)
    private readonly vehicleTelemetryRepository: Repository<VehicleTelemetry>,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Ingest meter telemetry data
   * Uses DUAL-PATH strategy:
   * 1. INSERT into historical table (append-only)
   * 2. UPSERT into status table (current state)
   */
  async ingestMeterTelemetry(
    dto: MeterTelemetryDto,
  ): Promise<{ success: boolean; message: string }> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const timestamp = new Date(dto.timestamp);

      // PATH 1: INSERT into historical store (cold data)
      await queryRunner.manager
        .createQueryBuilder()
        .insert()
        .into(MeterTelemetry)
        .values({
          meterId: dto.meterId,
          kwhConsumedAc: dto.kwhConsumedAc,
          voltage: dto.voltage,
          timestamp: timestamp,
        })
        .execute();

      // PATH 2: UPSERT into operational store (hot data)
      // PostgreSQL ON CONFLICT strategy for atomic updates
      await queryRunner.manager
        .createQueryBuilder()
        .insert()
        .into(MeterStatus)
        .values({
          meterId: dto.meterId,
          kwhConsumedAc: dto.kwhConsumedAc,
          voltage: dto.voltage,
          lastUpdateTimestamp: timestamp,
        })
        .orUpdate(
          ['kwh_consumed_ac', 'voltage', 'last_update_timestamp', 'updated_at'],
          ['meter_id'],
        )
        .execute();

      await queryRunner.commitTransaction();

      this.logger.log(
        `Meter telemetry ingested: ${dto.meterId} at ${dto.timestamp}`,
      );

      return {
        success: true,
        message: 'Meter telemetry ingested successfully',
      };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      this.logger.error(
        `Failed to ingest meter telemetry: ${error.message}`,
        error.stack,
      );
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  /**
   * Ingest vehicle telemetry data
   * Uses DUAL-PATH strategy:
   * 1. INSERT into historical table (append-only)
   * 2. UPSERT into status table (current state)
   */
  async ingestVehicleTelemetry(
    dto: VehicleTelemetryDto,
  ): Promise<{ success: boolean; message: string }> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const timestamp = new Date(dto.timestamp);

      // PATH 1: INSERT into historical store (cold data)
      await queryRunner.manager
        .createQueryBuilder()
        .insert()
        .into(VehicleTelemetry)
        .values({
          vehicleId: dto.vehicleId,
          soc: dto.soc,
          kwhDeliveredDc: dto.kwhDeliveredDc,
          batteryTemp: dto.batteryTemp,
          timestamp: timestamp,
        })
        .execute();

      // PATH 2: UPSERT into operational store (hot data)
      await queryRunner.manager
        .createQueryBuilder()
        .insert()
        .into(VehicleStatus)
        .values({
          vehicleId: dto.vehicleId,
          soc: dto.soc,
          kwhDeliveredDc: dto.kwhDeliveredDc,
          batteryTemp: dto.batteryTemp,
          lastUpdateTimestamp: timestamp,
        })
        .orUpdate(
          [
            'soc',
            'kwh_delivered_dc',
            'battery_temp',
            'last_update_timestamp',
            'updated_at',
          ],
          ['vehicle_id'],
        )
        .execute();

      await queryRunner.commitTransaction();

      this.logger.log(
        `Vehicle telemetry ingested: ${dto.vehicleId} at ${dto.timestamp}`,
      );

      return {
        success: true,
        message: 'Vehicle telemetry ingested successfully',
      };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      this.logger.error(
        `Failed to ingest vehicle telemetry: ${error.message}`,
        error.stack,
      );
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  /**
   * Batch ingestion for meter telemetry
   * Optimized for high throughput
   */
  async ingestMeterTelemetryBatch(
    dtos: MeterTelemetryDto[],
  ): Promise<{ success: boolean; processed: number }> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      // Batch INSERT into historical store
      const historicalData = dtos.map((dto) => ({
        meterId: dto.meterId,
        kwhConsumedAc: dto.kwhConsumedAc,
        voltage: dto.voltage,
        timestamp: new Date(dto.timestamp),
      }));

      if (historicalData.length > 0) {
        await queryRunner.manager
          .createQueryBuilder()
          .insert()
          .into(MeterTelemetry)
          .values(historicalData)
          .execute();
      }

      // Batch UPSERT into operational store
      for (const dto of dtos) {
        await queryRunner.manager
          .createQueryBuilder()
          .insert()
          .into(MeterStatus)
          .values({
            meterId: dto.meterId,
            kwhConsumedAc: dto.kwhConsumedAc,
            voltage: dto.voltage,
            lastUpdateTimestamp: new Date(dto.timestamp),
          })
          .orUpdate(
            [
              'kwh_consumed_ac',
              'voltage',
              'last_update_timestamp',
              'updated_at',
            ],
            ['meter_id'],
          )
          .execute();
      }

      await queryRunner.commitTransaction();

      this.logger.log(`Batch ingested ${dtos.length} meter telemetry records`);

      return { success: true, processed: dtos.length };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      this.logger.error(
        `Failed to batch ingest meter telemetry: ${error.message}`,
        error.stack,
      );
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  /**
   * Batch ingestion for vehicle telemetry
   * Optimized for high throughput
   */
  async ingestVehicleTelemetryBatch(
    dtos: VehicleTelemetryDto[],
  ): Promise<{ success: boolean; processed: number }> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      // Batch INSERT into historical store
      const historicalData = dtos.map((dto) => ({
        vehicleId: dto.vehicleId,
        soc: dto.soc,
        kwhDeliveredDc: dto.kwhDeliveredDc,
        batteryTemp: dto.batteryTemp,
        timestamp: new Date(dto.timestamp),
      }));

      if (historicalData.length > 0) {
        await queryRunner.manager
          .createQueryBuilder()
          .insert()
          .into(VehicleTelemetry)
          .values(historicalData)
          .execute();
      }

      // Batch UPSERT into operational store
      for (const dto of dtos) {
        await queryRunner.manager
          .createQueryBuilder()
          .insert()
          .into(VehicleStatus)
          .values({
            vehicleId: dto.vehicleId,
            soc: dto.soc,
            kwhDeliveredDc: dto.kwhDeliveredDc,
            batteryTemp: dto.batteryTemp,
            lastUpdateTimestamp: new Date(dto.timestamp),
          })
          .orUpdate(
            [
              'soc',
              'kwh_delivered_dc',
              'battery_temp',
              'last_update_timestamp',
              'updated_at',
            ],
            ['vehicle_id'],
          )
          .execute();
      }

      await queryRunner.commitTransaction();

      this.logger.log(
        `Batch ingested ${dtos.length} vehicle telemetry records`,
      );

      return { success: true, processed: dtos.length };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      this.logger.error(
        `Failed to batch ingest vehicle telemetry: ${error.message}`,
        error.stack,
      );
      throw error;
    } finally {
      await queryRunner.release();
    }
  }
}
