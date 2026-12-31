import { IsBoolean, IsOptional, IsString, MaxLength, Matches } from 'class-validator';

import { DATA_ES_ID_PATTERN } from '@shared/lib/data-es';

export class CreateLieuDto {
  @IsString()
  @MaxLength(255)
  nom: string;

  @IsString()
  adresse: string;

  @IsOptional()
  @IsBoolean()
  public?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  @Matches(DATA_ES_ID_PATTERN)
  data_es_id?: string | null;
}

export class UpdateLieuDto {
  @IsOptional()
  @IsString()
  @MaxLength(255)
  nom?: string;

  @IsOptional()
  @IsString()
  adresse?: string;

  @IsOptional()
  @IsBoolean()
  public?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  @Matches(DATA_ES_ID_PATTERN)
  data_es_id?: string | null;
}
