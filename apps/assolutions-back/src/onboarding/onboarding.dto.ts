import { IsEmail, IsOptional, IsString, MaxLength, Matches, MinLength } from 'class-validator';

export class BootstrapClubDto {
  @IsString()
  @MaxLength(100)
  @Matches(/\S/)
  club_name: string;

  @IsString()
  @MaxLength(100)
  @Matches(/\S/)
  activity: string;

  @IsEmail()
  @MaxLength(50)
  email: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  @MinLength(8)
  password?: string | null;
}

export class InviteOnboardingProfessorDto {
  @IsEmail()
  @MaxLength(50)
  email: string;

  @IsString()
  @MaxLength(100)
  @Matches(/\S/)
  first_name: string;

  @IsString()
  @MaxLength(100)
  @Matches(/\S/)
  last_name: string;
}
