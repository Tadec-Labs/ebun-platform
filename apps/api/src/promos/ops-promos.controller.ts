import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { StaffGuard } from '../auth/staff.guard';
import type { StaffContext, StaffRequest } from '../auth/staff.guard';
import { StaffRoles } from '../auth/staff-roles.decorator';
import { NoStoreInterceptor } from '../common/no-store.interceptor';
import { CreatePromoDto } from './dto/promo.dto';
import { PromosService } from './promos.service';

function staffOf(request: StaffRequest): StaffContext {
  if (!request.staff) throw new UnauthorizedException();
  return request.staff;
}

/** Ops starts, watches and closes promos. Finance can look. */
@Controller('ops/promos')
@UseGuards(StaffGuard)
@StaffRoles('ebun_admin', 'ebun_ops', 'ebun_finance')
@UseInterceptors(NoStoreInterceptor)
export class OpsPromosController {
  constructor(private readonly promos: PromosService) {}

  @Get()
  list() {
    return this.promos.list();
  }

  @Post()
  @StaffRoles('ebun_admin', 'ebun_ops')
  create(@Body() dto: CreatePromoDto, @Req() request: StaffRequest) {
    return this.promos.create(dto, staffOf(request).userId);
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.promos.get(id);
  }

  @Post(':id/close')
  @StaffRoles('ebun_admin', 'ebun_ops')
  close(@Param('id', ParseUUIDPipe) id: string, @Req() request: StaffRequest) {
    return this.promos.close(id, staffOf(request).userId);
  }
}
