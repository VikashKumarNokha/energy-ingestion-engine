import { Controller, Get, Param, Post } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiParam } from '@nestjs/swagger';
import { AnalyticsService } from '../services/analytics.service';
import { VehiclePerformanceDto } from '../dto/vehicle-performance.dto';

@ApiTags('Analytics')
@Controller('v1/analytics')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('performance/:vehicleId')
  @ApiOperation({
    summary: 'Get 24-hour vehicle performance analytics',
    description:
      'Returns comprehensive performance metrics including energy consumption, efficiency ratio, and battery temperature for the specified vehicle over the last 24 hours',
  })
  @ApiParam({
    name: 'vehicleId',
    description: 'Unique vehicle identifier',
    example: 'VEH001',
  })
  @ApiResponse({
    status: 200,
    description: 'Performance analytics retrieved successfully',
    type: VehiclePerformanceDto,
  })
  @ApiResponse({
    status: 404,
    description: 'Vehicle not found or no correlation exists',
  })
  async getVehiclePerformance(
    @Param('vehicleId') vehicleId: string,
  ): Promise<VehiclePerformanceDto> {
    return this.analyticsService.getVehiclePerformance(vehicleId);
  }

  @Post('refresh-views')
  @ApiOperation({
    summary: 'Refresh materialized views',
    description:
      'Manually trigger a refresh of the performance materialized views. This is typically done automatically on a schedule.',
  })
  @ApiResponse({
    status: 200,
    description: 'Materialized views refreshed successfully',
  })
  async refreshPerformanceViews(): Promise<{ message: string }> {
    await this.analyticsService.refreshPerformanceViews();
    return { message: 'Materialized views refreshed successfully' };
  }
}
