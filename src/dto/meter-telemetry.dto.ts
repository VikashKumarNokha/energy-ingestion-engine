import { IsString, IsNumber, IsDateString, Min } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class MeterTelemetryDto {
  @ApiProperty({
    description: 'Unique identifier for the smart meter',
    example: 'MTR001',
  })
  @IsString()
  meterId: string;

  @ApiProperty({
    description: 'AC power consumed from grid in kilowatt-hours',
    example: 150.5,
  })
  @IsNumber()
  @Min(0)
  kwhConsumedAc: number;

  @ApiProperty({
    description: 'Voltage reading in volts',
    example: 240.0,
  })
  @IsNumber()
  @Min(0)
  voltage: number;

  @ApiProperty({
    description: 'Timestamp of the reading',
    example: '2025-02-09T10:30:00Z',
  })
  @IsDateString()
  timestamp: string;
}

export class MeterTelemetryBatchDto {
  @ApiProperty({
    description: 'Array of meter telemetry readings',
    type: [MeterTelemetryDto],
  })
  data: MeterTelemetryDto[];
}
