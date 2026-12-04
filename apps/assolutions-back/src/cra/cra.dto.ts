import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, ValidateNested, IsDateString, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class OpenCraDto {
  @IsInt() contrat_prof_id: number;
  @IsInt() @Min(2000) annee: number;
  @IsInt() @Min(1) @Max(12) mois: number;
}

export class CraVersionDto {
  @IsOptional() @IsDateString() version?:string;
}

export class AddCraLigneDto extends CraVersionDto {
  @IsDateString() date: string;
  @IsString() type: string;
  @IsString() libelle: string;
  @IsNumber() quantite: number;
  @IsNumber() taux: number;
}

export class ReviewCraDto {
  @IsOptional() @IsString() @MaxLength(4000) commentaire?: string;
}

export class FinalizeFactureDto {
  @IsDateString() date_facture: string;
  @IsOptional() @IsString() numero?: string;
  @IsInt() document_id: number;
}

export class UpdateCraLigneDto extends CraVersionDto {
  @IsNumber() quantite: number;
  @IsNumber() taux: number;
}

export class AddCraSeanceDto extends CraVersionDto {
  @IsInt() seance_id: number;
  @IsNumber() quantite: number;
  @IsNumber() taux: number;
}

export class AdminCraLineEditDto extends UpdateCraLigneDto {
  @IsInt() @Min(1) id: number;
  @IsOptional() @IsDateString() date?: string;
  @IsOptional() @IsString() @MaxLength(30) type?: string;
  @IsOptional() @IsString() @MaxLength(255) libelle?: string;
}

export class ReturnCraDto extends ReviewCraDto {
  @IsOptional() @IsDateString() version?: string;

  @IsOptional() @IsArray() @ArrayMaxSize(500)
  @ValidateNested({ each: true }) @Type(() => AdminCraLineEditDto)
  modifications?: AdminCraLineEditDto[];

  @IsOptional() @IsArray() @ArrayMaxSize(500) @IsInt({ each: true }) @Min(1, { each: true })
  suppressions?: number[];

  @IsOptional() @IsArray() @ArrayMaxSize(100)
  @ValidateNested({ each: true }) @Type(() => AddCraLigneDto)
  ajouts?: AddCraLigneDto[];

  @IsOptional() @IsArray() @ArrayMaxSize(100)
  @ValidateNested({ each: true }) @Type(() => AddCraSeanceDto)
  seances?: AddCraSeanceDto[];
}
