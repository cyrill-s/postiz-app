import { Type } from 'class-transformer';
import {
  IsDefined,
  IsIn,
  IsUUID,
  IsString,
  Length,
  Matches,
  ValidateNested,
} from 'class-validator';

export class JulsWorkspaceDto {
  @IsString()
  @Length(1, 128)
  @Matches(/^[A-Za-z0-9_-]+$/)
  externalWorkspaceId: string;
}

class JulsOwnerDto {
  @IsString()
  @Length(1, 128)
  @Matches(/^[A-Za-z0-9_-]+$/)
  externalUserId: string;

  @IsString()
  @Length(1, 200)
  @Matches(/\S/)
  name: string;
}

class JulsOrganizationDto {
  @IsString()
  @Length(1, 200)
  @Matches(/\S/)
  name: string;
}

export class JulsProvisionDto extends JulsWorkspaceDto {
  @IsDefined()
  @ValidateNested()
  @Type(() => JulsOwnerDto)
  owner: JulsOwnerDto;

  @IsDefined()
  @ValidateNested()
  @Type(() => JulsOrganizationDto)
  organization: JulsOrganizationDto;
}

export class JulsHandoffDto extends JulsWorkspaceDto {
  @IsString()
  @Length(1, 128)
  @Matches(/^[A-Za-z0-9_-]+$/)
  actorExternalUserId: string;
}

export class JulsMaxChannelDto extends JulsHandoffDto {
  @IsString()
  @Matches(/^-?[1-9][0-9]{0,15}$/)
  channelId: string;

  // Juls obtains this identity from the one-time code sent to the MAX bot.
  // Postiz independently checks that this user is an administrator of channelId.
  @IsString()
  @Matches(/^[1-9][0-9]{0,15}$/)
  maxUserId: string;
}

export class JulsVkDto extends JulsHandoffDto {
  @IsUUID('4')
  requestId: string;
}

export class JulsVkConnectDto extends JulsVkDto {
  @IsString()
  @Matches(/^[1-9][0-9]{0,15}$/)
  groupId: string;
}

export class JulsVkCallbackDto {
  @IsString()
  @Matches(/^juls_vk_[A-Za-z0-9_-]{43}$/)
  state: string;

  @IsString()
  @Length(0, 2048)
  code: string;

  @IsString()
  @Length(0, 512)
  device: string;
}

export class JulsMetaProviderDto {
  @IsIn(['instagram-standalone', 'threads'])
  provider: 'instagram-standalone' | 'threads';
}

export class JulsMetaDto extends JulsHandoffDto {
  @IsIn(['instagram-standalone', 'threads'])
  provider: JulsMetaProviderDto['provider'];
}

export class JulsMetaStartDto extends JulsMetaDto {
  @IsIn(['telegram', 'max'])
  channel: 'telegram' | 'max';
}

export class JulsMetaConnectDto extends JulsMetaDto {
  @IsUUID('4')
  requestId: string;
}

export class JulsMetaCallbackDto extends JulsMetaProviderDto {
  @IsString()
  @Matches(/^juls_meta_(telegram|max)_[A-Za-z0-9_-]{43}$/)
  state: string;

  @IsString()
  @Length(0, 2048)
  code: string;
}
