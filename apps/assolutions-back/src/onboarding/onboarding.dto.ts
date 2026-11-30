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

  @IsEmail()
  @MaxLength(50)
  club_email: string;

  @IsOptional() @IsString() @MaxLength(30)
  phone?: string;

  @IsString() @MaxLength(128) @MinLength(8) @Matches(/\d/)
  password: string;
}

