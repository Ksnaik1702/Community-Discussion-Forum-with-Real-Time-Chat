import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { MsgType, Role, RoomType } from '@prisma/client';
import { IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { CurrentUser, JwtUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { NotifyService } from '../notify/notify.service';
import { PrismaService } from '../prisma/prisma.service';

class CreateRoomDto {
  @IsString()
  @MinLength(2)
  @MaxLength(40)
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;
}

class CreateDmDto {
  @IsString()
  targetUserId!: string;
}

class SendMessageDto {
  @IsOptional()
  @IsEnum(MsgType)
  type?: MsgType;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  text?: string;

  @IsOptional()
  @IsString()
  fileUrl?: string;
}

function toSlug(name: string) {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

@Controller('chat')
export class ChatController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifySvc: NotifyService,
  ) {}

  @Get('rooms')
  @UseGuards(JwtAuthGuard)
  async listRooms(@CurrentUser() user: JwtUser) {
    const [channels, dms] = await Promise.all([
      this.prisma.room.findMany({
        where: { kind: RoomType.CHANNEL },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.room.findMany({
        where: {
          kind: RoomType.DM,
          members: { some: { userId: user.sub } },
        },
        include: {
          members: {
            include: {
              user: { select: { id: true, username: true, name: true, avatarUrl: true } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    return { channels, dms };
  }

  @Post('rooms')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.MOD, Role.ADMIN)
  async createChannel(@Body() dto: CreateRoomDto) {
    const slug = toSlug(dto.name);
    if (!slug) throw new BadRequestException('Invalid channel name');
    return this.prisma.room.upsert({
      where: { slug },
      update: { name: dto.name, description: dto.description },
      create: {
        kind: RoomType.CHANNEL,
        name: dto.name,
        slug,
        description: dto.description,
      },
    });
  }

  @Post('dm')
  @UseGuards(JwtAuthGuard)
  async getOrCreateDm(@CurrentUser() user: JwtUser, @Body() dto: CreateDmDto) {
    if (dto.targetUserId === user.sub) {
      throw new BadRequestException('Cannot create a DM with yourself');
    }

    const target = await this.prisma.user.findUnique({ where: { id: dto.targetUserId } });
    if (!target) throw new NotFoundException('Target user not found');

    const existing = await this.prisma.room.findFirst({
      where: {
        kind: RoomType.DM,
        AND: [
          { members: { some: { userId: user.sub } } },
          { members: { some: { userId: dto.targetUserId } } },
        ],
      },
      include: {
        members: {
          include: {
            user: { select: { id: true, username: true, name: true, avatarUrl: true } },
          },
        },
      },
    });

    if (existing) return existing;

    return this.prisma.room.create({
      data: {
        kind: RoomType.DM,
        members: {
          create: [{ userId: user.sub }, { userId: dto.targetUserId }],
        },
      },
      include: {
        members: {
          include: {
            user: { select: { id: true, username: true, name: true, avatarUrl: true } },
          },
        },
      },
    });
  }

  @Get('rooms/:id/messages')
  @UseGuards(JwtAuthGuard)
  async getMessages(
    @CurrentUser() user: JwtUser,
    @Param('id') roomId: string,
    @Query('limit') limit = '50',
  ) {
    const room = await this.prisma.room.findUnique({
      where: { id: roomId },
      include: { members: true },
    });
    if (!room) throw new NotFoundException('Room not found');
    if (room.kind === RoomType.DM && !room.members.some((m) => m.userId === user.sub)) {
      throw new ForbiddenException('Not a participant in this DM');
    }

    const msgs = await this.prisma.message.findMany({
      where: { roomId },
      orderBy: { createdAt: 'desc' },
      take: Math.min(100, Math.max(1, Number(limit) || 50)),
      include: {
        author: { select: { id: true, username: true, name: true, avatarUrl: true, role: true } },
      },
    });
    return msgs.reverse();
  }

  @Post('rooms/:id/messages')
  @UseGuards(JwtAuthGuard)
  async sendMessage(
    @CurrentUser() user: JwtUser,
    @Param('id') roomId: string,
    @Body() dto: SendMessageDto,
  ) {
    if (!dto.text?.trim() && !dto.fileUrl) {
      throw new BadRequestException('Message text or fileUrl is required');
    }

    const room = await this.prisma.room.findUnique({
      where: { id: roomId },
      include: { members: true },
    });
    if (!room) throw new NotFoundException('Room not found');
    if (room.kind === RoomType.DM && !room.members.some((m) => m.userId === user.sub)) {
      throw new ForbiddenException('Not a participant in this DM');
    }

    const message = await this.prisma.message.create({
      data: {
        roomId,
        authorId: user.sub,
        type: dto.type || (dto.fileUrl ? MsgType.FILE : MsgType.TEXT),
        text: dto.text?.trim(),
        fileUrl: dto.fileUrl,
      },
      include: {
        author: { select: { id: true, username: true, name: true, avatarUrl: true, role: true } },
      },
    });

    if (room.kind === RoomType.DM) {
      for (const member of room.members) {
        if (member.userId !== user.sub) {
          await this.notifySvc.createNotification(member.userId, 'dm', {
            byUserId: user.sub,
            byUsername: user.username,
            roomId,
            preview: (dto.text || 'Sent an attachment').slice(0, 120),
          });
        }
      }
    }

    if (dto.text) {
      await this.notifySvc.notifyMentions(dto.text, { id: user.sub, username: user.username }, {
        roomId,
        preview: dto.text.slice(0, 120),
      });
    }

    await this.notifySvc.dispatchWebhookEvent('message.created', {
      id: message.id,
      roomId,
      author: user.username,
      text: message.text,
    });

    return message;
  }
}
