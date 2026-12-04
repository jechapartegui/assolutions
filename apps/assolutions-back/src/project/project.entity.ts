import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity({ name: 'project' })
export class ProjectEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 100 })
  nom: string;

  @Column({ type: 'boolean', default: false })
  actif: boolean;
  
  @Column({ type: 'boolean', default: true })
  public: boolean;

  @Column({ type: 'date' })
  date_debut: string; // date -> string 'YYYY-MM-DD' (simple & fiable)

  @Column({ type: 'date' })
  date_fin: string;

  @Column({ type: 'jsonb', nullable: true })
  contact: any | null;

  @Column({ type: 'jsonb', nullable: true })
  adresse: any | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  activite: string | null;

  @Column({ type: 'varchar', length: 10, nullable: true })
  lang: string | null;

  @Column({ type: 'text', nullable: true })
  logo: string | null;

  @Column({ type: 'varchar', length: 7, nullable: true })
  couleur: string | null;

  @Index({ unique: true })
  @Column({ type: 'varchar', length: 50 })
  login: string;

  @Column({ type: 'varchar' })
  password: string;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  date_creation: Date;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  date_maj: Date;

  @Column({ type: 'text', nullable: true })
  activation_token: string | null;

  // Paramétrage de paiement : exclu de toutes les lectures ordinaires du projet.
  @Column({type:'varchar',length:20,nullable:true,select:false}) paiement_mode: string|null;
  @Column({type:'varchar',length:200,nullable:true,select:false}) helloasso_organization_slug:string|null;
  @Column({type:'varchar',length:500,nullable:true,select:false}) helloasso_client_id:string|null;
  @Column({type:'text',nullable:true,select:false}) helloasso_client_secret_enc:string|null;
  @Column({type:'timestamptz',nullable:true,select:false}) helloasso_verified_at:Date|null;

  // FK vers compte(id) : colonne s'appelle "compte" en DB
  @Column({ type: 'int' })
  compte: number;
}
