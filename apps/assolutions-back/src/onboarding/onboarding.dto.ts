import { Type } from 'class-transformer';
import { IsDateString, IsEmail, IsIn, IsObject, IsOptional, IsString, MaxLength, Matches, MinLength, ValidateNested } from 'class-validator';
import { DATA_ES_ID_PATTERN } from '@shared/lib/data-es';
import type { BootstrapClubOptions, BootstrapLanguage } from '@shared/lib/onboarding-plan';

class BootstrapAddressDto {
  @IsString() @MaxLength(255) @Matches(/\S/) Street: string;
  @IsOptional() @IsString() @MaxLength(20) PostCode?: string;
  @IsString() @MaxLength(100) @Matches(/\S/) City: string;
  @IsString() @MaxLength(100) @Matches(/\S/) Country: string;
}

class BootstrapSeasonDto {
  @IsString() @MaxLength(10) @Matches(/\S/) name: string;
  @IsDateString({ strict: true }) @Matches(/^\d{4}-\d{2}-\d{2}$/) start: string;
  @IsDateString({ strict: true }) @Matches(/^\d{4}-\d{2}-\d{2}$/) end: string;
  @IsOptional() @IsString() @MaxLength(100) group_name?: string;
}

class BootstrapVenueDto {
  @IsString() @MaxLength(255) @Matches(/\S/) name: string;
  @IsString() @MaxLength(500) @Matches(/\S/) address: string;
  @IsOptional() @IsString() @MaxLength(32) @Matches(DATA_ES_ID_PATTERN) data_es_id?: string;
}

export class BootstrapClubDto implements BootstrapClubOptions {
  @IsString() @MaxLength(100) @Matches(/\S/) club_name: string;
  @IsString() @MaxLength(100) @Matches(/\S/) activity: string;
  @IsEmail() @MaxLength(50) email: string;
  @IsEmail() @MaxLength(50) club_email: string;
  @IsOptional() @IsString() @MaxLength(30) phone?: string;
  @IsString() @MaxLength(128) @MinLength(8) @Matches(/\d/) password: string;

  @IsOptional() @IsIn(['fr', 'en']) lang?: BootstrapLanguage;
  @IsOptional() @Matches(/^#[0-9a-f]{6}$/i) couleur?: string;
  @IsOptional() @IsObject() @ValidateNested() @Type(() => BootstrapAddressDto) adresse?: BootstrapAddressDto;
  @IsOptional() @IsObject() @ValidateNested() @Type(() => BootstrapSeasonDto) season?: BootstrapSeasonDto;
  @IsOptional() @IsObject() @ValidateNested() @Type(() => BootstrapVenueDto) venue?: BootstrapVenueDto;
}
