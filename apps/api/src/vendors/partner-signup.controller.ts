import {
  Body,
  Controller,
  HttpCode,
  NotFoundException,
  Post,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import {
  MAX_PHOTO_BYTES,
  type UploadedPhoto,
} from '../storage/public-photos.service';
import { PartnerSignupDto } from './dto/vendor.dto';
import { PartnerSignupService } from './partner-signup.service';

/**
 * Public: a business signs itself up as a partner. 404s until
 * PARTNER_SELF_SERVE=true, so the web page can fall back to WhatsApp.
 * Throttled hard (5 an hour per IP; the page checks the number first so typos don't spend these): each call creates a partner row.
 * JSON, or multipart with the first gift's optional `photo`.
 */
@Controller('partners')
export class PartnerSignupController {
  constructor(private readonly signup: PartnerSignupService) {}

  @Post('signup')
  @HttpCode(201)
  @Throttle({ default: { limit: 5, ttl: 3_600_000 } })
  @UseInterceptors(
    FileInterceptor('photo', {
      limits: { fileSize: MAX_PHOTO_BYTES, files: 1 },
    }),
  )
  create(
    @Body() dto: PartnerSignupDto,
    @UploadedFile() photo: UploadedPhoto | undefined,
    @Req() request: Request,
  ) {
    if (!this.signup.isEnabled()) throw new NotFoundException();
    return this.signup.signup(
      dto,
      {
        ipAddress: request.ip ?? null,
        userAgent: request.headers['user-agent'] ?? null,
      },
      photo,
    );
  }
}
