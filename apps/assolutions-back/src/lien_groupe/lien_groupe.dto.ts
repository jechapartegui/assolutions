import { ArrayMaxSize, IsArray, IsIn, IsInt, Min, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateLienGroupeDto {
  @IsInt()
  groupe_id: number;

  @IsInt()
  object_id: number;

  @IsString()
  @MaxLength(50)
  object_type: string;
}

export class UpdateLienGroupeDto {
  @IsOptional()
  @IsInt()
  object_id?: number;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  object_type?: string;
}

/** The expected group ids protect against overwriting a concurrent list edit. */
export class UpdateGroupesForPersonneDto {
  @IsInt() @Min(1)
  personneId: number;

  @IsInt() @Min(1)
  saisonId: number;

  @IsArray() @ArrayMaxSize(1000) @IsInt({ each: true }) @Min(1, { each: true })
  groupeIds: number[];

  @IsArray() @ArrayMaxSize(1000) @IsInt({ each: true }) @Min(1, { each: true })
  expectedGroupIds: number[];
}

/** Guarded inline edit: only group links, never schedule or attendance fields. */
export class UpdatePlanningGroupesDto {
  @IsIn(['cours', 'séance'])
  objectType: 'cours' | 'séance';

  @IsInt() @Min(1)
  objectId: number;

  @IsInt() @Min(1)
  saisonId: number;

  @IsArray() @ArrayMaxSize(1000) @IsInt({ each: true }) @Min(1, { each: true })
  groupeIds: number[];

  @IsArray() @ArrayMaxSize(1000) @IsInt({ each: true }) @Min(1, { each: true })
  expectedGroupIds: number[];
}
