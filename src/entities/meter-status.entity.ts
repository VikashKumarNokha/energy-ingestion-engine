import {
  Entity,
  Column,
  PrimaryColumn,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('meter_status')
export class MeterStatus {
  @PrimaryColumn({ name: 'meter_id', type: 'varchar', length: 50 })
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

  @Column({ name: 'last_update_timestamp', type: 'timestamp' })
  lastUpdateTimestamp: Date;

  @CreateDateColumn({ name: 'created_at', type: 'timestamp' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamp' })
  updatedAt: Date;
}
