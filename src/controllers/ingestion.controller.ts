import {
  Controller,
  Post,
  Body,
  HttpCode,
  HttpStatus,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { IngestionService } from '../services/ingestion.service';
import {
  MeterTelemetryDto,
  MeterTelemetryBatchDto,
} from '../dto/meter-telemetry.dto';
import {
  VehicleTelemetryDto,
  VehicleTelemetryBatchDto,
} from '../dto/vehicle-telemetry.dto';

@ApiTags('Ingestion')
@Controller('v1/ingest')
@UsePipes(new ValidationPipe({ transform: true }))
export class IngestionController {
  constructor(private readonly ingestionService: IngestionService) {}

  @Post('meter')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Ingest meter telemetry',
    description: 'Ingest a single meter telemetry reading',
  })
  @ApiResponse({
    status: 201,
    description: 'Telemetry successfully ingested',
  })
  @ApiResponse({ status: 400, description: 'Invalid input data' })
  async ingestMeterTelemetry(@Body() dto: MeterTelemetryDto) {
    return this.ingestionService.ingestMeterTelemetry(dto);
  }

  @Post('vehicle')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Ingest vehicle telemetry',
    description: 'Ingest a single vehicle telemetry reading',
  })
  @ApiResponse({
    status: 201,
    description: 'Telemetry successfully ingested',
  })
  @ApiResponse({ status: 400, description: 'Invalid input data' })
  async ingestVehicleTelemetry(@Body() dto: VehicleTelemetryDto) {
    return this.ingestionService.ingestVehicleTelemetry(dto);
  }

  @Post('meter/batch')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Batch ingest meter telemetry',
    description:
      'Ingest multiple meter telemetry readings in a single request',
  })
  @ApiResponse({
    status: 201,
    description: 'Batch telemetry successfully ingested',
  })
  @ApiResponse({ status: 400, description: 'Invalid input data' })
  async ingestMeterTelemetryBatch(@Body() dto: MeterTelemetryBatchDto) {
    return this.ingestionService.ingestMeterTelemetryBatch(dto.data);
  }

  @Post('vehicle/batch')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Batch ingest vehicle telemetry',
    description:
      'Ingest multiple vehicle telemetry readings in a single request',
  })
  @ApiResponse({
    status: 201,
    description: 'Batch telemetry successfully ingested',
  })
  @ApiResponse({ status: 400, description: 'Invalid input data' })
  async ingestVehicleTelemetryBatch(@Body() dto: VehicleTelemetryBatchDto) {
    return this.ingestionService.ingestVehicleTelemetryBatch(dto.data);
  }
}
