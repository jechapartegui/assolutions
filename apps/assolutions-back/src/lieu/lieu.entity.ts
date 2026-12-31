import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

import type { DataEsEquipment } from '@shared/lib/data-es';

@Entity({ name: 'lieu' })
@Index('uq_lieu_project_data_es_id', ['project_id', 'data_es_id'], { unique: true, where: 'data_es_id IS NOT NULL' })
export class LieuEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'int' })
  project_id: number;

  @Column({ type: 'varchar', length: 255 })
  nom: string;

  @Column({ type: 'text' })
  adresse: string;

  @Column({ type: 'boolean', default: false })
  public: boolean;

  @Column({ type: 'varchar', length: 32, nullable: true })
  data_es_id: string | null;

  @Column({ type: 'jsonb', nullable: true })
  data_es: DataEsEquipment | null;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  date_creation: Date;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  date_maj: Date;
}
