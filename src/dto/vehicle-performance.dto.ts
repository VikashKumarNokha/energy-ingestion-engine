import { ApiProperty } from '@nestjs/swagger';

export class VehiclePerformanceDto {
  @ApiProperty({
    description: 'Vehicle identifier',
    example: 'VEH001',
  })
  vehicleId: string;

  @ApiProperty({
    description: 'Associated meter identifier',
    example: 'MTR001',
  })
  meterId: string;

  @ApiProperty({
    description: 'Total AC energy consumed from grid in kWh (24 hours)',
    example: 150.5,
  })
  totalKwhConsumedAc: number;

  @ApiProperty({
    description: 'Total DC energy delivered to battery in kWh (24 hours)',
    example: 128.0,
  })
  totalKwhDeliveredDc: number;

  @ApiProperty({
    description: 'Efficiency ratio (DC delivered / AC consumed)',
    example: 0.85,
  })
  efficiencyRatio: number;

  @ApiProperty({
    description: 'Average battery temperature in Celsius',
    example: 32.5,
  })
  avgBatteryTemp: number;

  @ApiProperty({
    description: 'Number of data points in 24-hour period',
    example: 1440,
  })
  readingCount: number;

  @ApiProperty({
    description: 'Start of 24-hour analysis period',
    example: '2025-02-08T10:30:00Z',
  })
  periodStart: Date;

  @ApiProperty({
    description: 'End of 24-hour analysis period',
    example: '2025-02-09T10:30:00Z',
  })
  periodEnd: Date;

  @ApiProperty({
    description: 'Efficiency status indicator',
    example: 'HEALTHY',
    enum: ['HEALTHY', 'WARNING', 'CRITICAL'],
  })
  status: 'HEALTHY' | 'WARNING' | 'CRITICAL';
}
