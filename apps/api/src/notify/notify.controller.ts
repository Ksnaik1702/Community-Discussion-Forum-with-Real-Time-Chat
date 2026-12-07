import { Body, Controller, Delete, Get, Param, Post, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { ArrayNotEmpty, IsArray, IsOptional, IsString, IsUrl } from 'class-validator';
import { CurrentUser, JwtUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { PrismaService } from '../prisma/prisma.service';
import { NotifyService } from './notify.service';

class CreateWebhookDto {
  @IsUrl({ require_tld: false })
  url!: string;

  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  events!: string[];

  @IsOptional()
  @IsString()
  secret?: string;
}

@Controller('notify')
export class NotifyController {
  constructor(
    private readonly notifySvc: NotifyService,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  @UseGuards(JwtAuthGuard)
  list(@CurrentUser() user: JwtUser) {
    return this.notifySvc.listForUser(user.sub);
  }

  @Post('seen')
  @UseGuards(JwtAuthGuard)
  markAllSeen(@CurrentUser() user: JwtUser) {
    return this.notifySvc.markSeen(user.sub);
  }

  @Post(':id/seen')
  @UseGuards(JwtAuthGuard)
  markOneSeen(@CurrentUser() user: JwtUser, @Param('id') id: string) {
    return this.notifySvc.markSeen(user.sub, id);
  }

  @Get('webhooks')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  listWebhooks() {
    return this.prisma.webhook.findMany({ orderBy: { createdAt: 'desc' } });
  }

  @Post('webhooks')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  registerWebhook(@Body() dto: CreateWebhookDto) {
    return this.prisma.webhook.create({
      data: { url: dto.url, events: dto.events, secret: dto.secret },
    });
  }

  @Delete('webhooks/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  deleteWebhook(@Param('id') id: string) {
    return this.prisma.webhook.delete({ where: { id } });
  }
}
