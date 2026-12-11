import {
  Body,
  Controller,
  HttpCode,
  NotFoundException,
  Post,
  Req,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { PartnerSignupDto } from './dto/vendor.dto';
import { PartnerSignupService } from './partner-signup.service';

/**
 * Public: a business signs itself up as a partner. 404s until
 * PARTNER_SELF_SERVE=true, so the web page can fall back to WhatsApp.
 * Throttled hard (3 an hour per IP): each call creates a partner row.
 */
@Controller('partners')
export class PartnerSignupController {
  constructor(private readonly signup: PartnerSignupService) {}

  @Post('signup')
  @HttpCode(201)
  @Throttle({ default: { limit: 3, ttl: 3_600_000 } })
  create(@Body() dto: PartnerSignupDto, @Req() request: Request) {
    if (!this.signup.isEnabled()) throw new NotFoundException();
    return this.signup.signup(dto, {
      ipAddress: request.ip ?? null,
      userAgent: request.headers['user-agent'] ?? null,
    });
  }
}
