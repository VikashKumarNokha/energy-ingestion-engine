import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
} from 'typeorm';

@Entity('meter_telemetry')
export class MeterTelemetry {
  @PrimaryGeneratedColumn('increment', { type: 'bigint' })
  id: number;

  @Column({ name: 'meter_id', type: 'varchar', length: 50 })
  meterId: string;

  @Column({
    name: 'kwh_consumed_ac',
    type: 'decimal',
    precision: 10,
    scale: 3,
  })
  kwhConsumedAc: number;

  @Column({ name: 'voltage', type: 'decimal', precision: 6, scale: 2 })
  voltage: number;

  @Column({ name: 'timestamp', type: 'timestamp' })
  timestamp: Date;

  @CreateDateColumn({ name: 'ingestion_time', type: 'timestamp' })
  ingestionTime: Date;
}
