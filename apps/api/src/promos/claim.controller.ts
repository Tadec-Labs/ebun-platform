import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  UseInterceptors,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { NoStoreInterceptor } from '../common/no-store.interceptor';
import { ClaimPromoDto } from './dto/promo.dto';
import { PromosService } from './promos.service';

/**
 * The stand's QR code lands here. Public: anyone with the link can see
 * the giveaway and claim one gift per WhatsApp number.
 *
 * Rate limits are per IP, and a busy stand shares one: venue Wi-Fi, or
 * a mobile network's shared address. So the claim limit is generous;
 * the seat count, one-per-number rule and closing time are what bound a
 * promo, all enforced in claim_promo_seat().
 */
@Controller('claim')
@UseInterceptors(NoStoreInterceptor)
export class ClaimController {
  constructor(private readonly promos: PromosService) {}

  @Get(':token')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  view(@Param('token', ParseUUIDPipe) token: string) {
    return this.promos.publicView(token);
  }

  @Post(':token')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  claim(
    @Param('token', ParseUUIDPipe) token: string,
    @Body() dto: ClaimPromoDto,
  ) {
    return this.promos.claim(token, dto);
  }
}
