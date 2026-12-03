import { Transform } from 'class-transformer';
import {
  Equals,
  IsBoolean,
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** Ops starts a promo: a sponsor gives `seats` vouchers of one gift. */
export class CreatePromoDto {
  @IsUUID()
  sponsorVendorId!: string;

  @IsUUID()
  giftTemplateId!: string;

  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  title!: string;

  /** Who the gift is "from" on the reveal, e.g. "SendEbun x Velisse". */
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  senderDisplayName!: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  messageText?: string;

  @IsInt()
  @Min(1)
  @Max(1000)
  seats!: number;

  /** Days a visitor has to use the voucher. */
  @IsOptional()
  @IsInt()
  @Min(7)
  @Max(90)
  giftDays?: number;

  /** When claiming stops. */
  @IsDateString()
  closesAt!: string;
}

/** A visitor at the stand claims their gift. */
export class ClaimPromoDto {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name!: string;

  @IsString()
  @MaxLength(30)
  phone!: string;

  /** "SendEbun can message me about my gift and future offers." Must be ticked. */
  @IsBoolean()
  @Equals(true)
  consent!: boolean;
}
