import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { IsIn, IsOptional, IsString, MinLength } from 'class-validator';
import { CurrentUser, JwtUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { JobsService } from '../jobs/jobs.service';
import { NotifyService } from '../notify/notify.service';
import { PrismaService } from '../prisma/prisma.service';
import { SearchService } from '../search/search.service';

class FlagDto {
  @IsOptional()
  @IsString()
  postId?: string;

  @IsOptional()
  @IsString()
  commentId?: string;

  @IsString()
  @MinLength(3)
  reason!: string;
}

class ResolveFlagDto {
  @IsIn(['APPROVED', 'REJECTED'])
  status!: 'APPROVED' | 'REJECTED';
}

class BanUserDto {
  @IsOptional()
  @IsString()
  reason?: string;
}

@Controller('moderation')
export class ModerationController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jobsSvc: JobsService,
    private readonly notifySvc: NotifyService,
    private readonly searchSvc: SearchService,
  ) {}

  @Post('flag')
  @UseGuards(JwtAuthGuard)
  async flag(@CurrentUser() user: JwtUser, @Body() dto: FlagDto) {
    if (!dto.postId && !dto.commentId) {
      throw new BadRequestException('postId or commentId is required');
    }

    const flag = await this.prisma.flag.create({
      data: {
        targetPostId: dto.postId,
        targetCommentId: dto.commentId,
        reason: dto.reason,
        reporterId: user.sub,
      },
    });

    await this.jobsSvc.enqueueModTriage(flag.id, dto.reason);
    return flag;
  }

  @Get('queue')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.MOD, Role.ADMIN)
  queue() {
    return this.prisma.flag.findMany({
      where: { status: 'PENDING' },
      orderBy: { createdAt: 'desc' },
      include: {
        reporter: { select: { id: true, username: true, name: true } },
        targetPost: {
          select: {
            id: true,
            title: true,
            contentMd: true,
            author: { select: { id: true, username: true } },
          },
        },
        targetComment: {
          select: {
            id: true,
            contentMd: true,
            postId: true,
            author: { select: { id: true, username: true } },
          },
        },
      },
    });
  }

  @Post('resolve/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.MOD, Role.ADMIN)
  async resolve(
    @CurrentUser() user: JwtUser,
    @Param('id') id: string,
    @Body() dto: ResolveFlagDto,
  ) {
    const flag = await this.prisma.flag.findUnique({ where: { id } });
    if (!flag) throw new NotFoundException('Flag not found');

    const updated = await this.prisma.flag.update({
      where: { id },
      data: {
        status: dto.status,
        resolvedBy: user.sub,
        resolvedAt: new Date(),
      },
    });

    // APPROVED means the flag is upheld -> remove offending content
    if (dto.status === 'APPROVED') {
      if (flag.targetPostId) {
        await this.prisma.post.update({
          where: { id: flag.targetPostId },
          data: { isRemoved: true },
        });
        await this.searchSvc.removePost(flag.targetPostId);
      }
      if (flag.targetCommentId) {
        await this.prisma.comment.update({
          where: { id: flag.targetCommentId },
          data: { isRemoved: true },
        });
      }
    }

    return updated;
  }

  @Post('ban/:userId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.MOD, Role.ADMIN)
  async banUser(@Param('userId') userId: string, @Body() dto: BanUserDto) {
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        isBanned: true,
        bannedReason: dto.reason || 'Violated community guidelines',
      },
      select: { id: true, username: true, isBanned: true, bannedReason: true },
    });
    await this.notifySvc.createNotification(userId, 'system', {
      message: `Account restricted: ${updated.bannedReason}`,
    });
    return updated;
  }

  @Post('unban/:userId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.MOD, Role.ADMIN)
  unbanUser(@Param('userId') userId: string) {
    return this.prisma.user.update({
      where: { id: userId },
      data: { isBanned: false, bannedReason: null },
      select: { id: true, username: true, isBanned: true },
    });
  }

  @Post('digest/run')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  triggerDigest() {
    return this.jobsSvc.runDailyDigest();
  }
}
