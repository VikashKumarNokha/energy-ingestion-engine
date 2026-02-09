import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MeterStatus } from '../entities/meter-status.entity';
import { VehicleStatus } from '../entities/vehicle-status.entity';
import { MeterTelemetry } from '../entities/meter-telemetry.entity';
import { VehicleTelemetry } from '../entities/vehicle-telemetry.entity';
import { VehicleMeterCorrelation } from '../entities/vehicle-meter-correlation.entity';
import { IngestionService } from '../services/ingestion.service';
import { AnalyticsService } from '../services/analytics.service';
import { IngestionController } from '../controllers/ingestion.controller';
import { AnalyticsController } from '../controllers/analytics.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      MeterStatus,
      VehicleStatus,
      MeterTelemetry,
      VehicleTelemetry,
      VehicleMeterCorrelation,
    ]),
  ],
  controllers: [IngestionController, AnalyticsController],
  providers: [IngestionService, AnalyticsService],
  exports: [IngestionService, AnalyticsService],
})
export class TelemetryModule {}
