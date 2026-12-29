import 'reflect-metadata';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';

class LinkButton {
  @IsString()
  @MaxLength(64)
  @Matches(/^(?!.*[\r\n])\S(?:.*\S)?$/u)
  text!: string;

  @IsString()
  @MaxLength(2048)
  @IsUrl({ protocols: ['https'], require_protocol: true, disallow_auth: true })
  url!: string;
}

export class LinkSettingsDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(3)
  @ArrayUnique((item: LinkButton) => item?.url)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => LinkButton)
  linkButtons?: LinkButton[];
}

export class TelegramSettingsDto extends LinkSettingsDto {
  @IsOptional()
  @IsBoolean()
  separateText?: boolean;

  @IsOptional()
  @IsBoolean()
  captionAbove?: boolean;

  @IsOptional()
  @IsBoolean()
  photoSpoiler?: boolean;

  @IsOptional()
  @IsBoolean()
  hideLinkPreview?: boolean;
}
