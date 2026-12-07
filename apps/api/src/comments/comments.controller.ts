import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  NotFoundException,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { VoteType } from '@prisma/client';
import { IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { CurrentUser, JwtUser } from '../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { evaluateToxicity } from '../common/utils/moderation.util';
import { JobsService } from '../jobs/jobs.service';
import { NotifyService } from '../notify/notify.service';
import { PrismaService } from '../prisma/prisma.service';

class CreateCommentDto {
  @IsString()
  postId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(10000)
  contentMd!: string;

  @IsOptional()
  @IsString()
  parentId?: string;
}

class CommentVoteDto {
  @IsEnum(VoteType)
  type!: VoteType;
}

@Controller('comments')
export class CommentsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifySvc: NotifyService,
    private readonly jobsSvc: JobsService,
  ) {}

  @Post()
  @UseGuards(JwtAuthGuard)
  async add(@CurrentUser() user: JwtUser, @Body() dto: CreateCommentDto) {
    const post = await this.prisma.post.findFirst({
      where: { id: dto.postId, isRemoved: false },
      select: { id: true, title: true, authorId: true },
    });
    if (!post) throw new NotFoundException('Post not found');

    const comment = await this.prisma.comment.create({
      data: {
        postId: dto.postId,
        authorId: user.sub,
        contentMd: dto.contentMd,
        parentId: dto.parentId,
      },
      include: {
        author: { select: { id: true, username: true, name: true, avatarUrl: true, role: true } },
      },
    });

    if (post.authorId !== user.sub) {
      await this.notifySvc.createNotification(post.authorId, 'reply', {
        byUserId: user.sub,
        byUsername: user.username,
        postId: post.id,
        commentId: comment.id,
        preview: dto.contentMd.slice(0, 120),
      });
    }

    if (dto.parentId) {
      const parent = await this.prisma.comment.findUnique({
        where: { id: dto.parentId },
        select: { authorId: true },
      });
      if (parent && parent.authorId !== user.sub && parent.authorId !== post.authorId) {
        await this.notifySvc.createNotification(parent.authorId, 'reply', {
          byUserId: user.sub,
          byUsername: user.username,
          postId: post.id,
          commentId: comment.id,
          preview: dto.contentMd.slice(0, 120),
        });
      }
    }

    await this.notifySvc.notifyMentions(dto.contentMd, { id: user.sub, username: user.username }, {
      postId: post.id,
      commentId: comment.id,
      preview: dto.contentMd.slice(0, 120),
    });

    const tox = evaluateToxicity(dto.contentMd);
    if (tox.flagged) {
      const flag = await this.prisma.flag.create({
        data: {
          targetCommentId: comment.id,
          reporterId: user.sub,
          reason: `Auto-flagged comment: ${tox.reasons.join('; ')}`,
          toxicityScore: tox.score,
        },
      });
      await this.jobsSvc.enqueueModTriage(flag.id, flag.reason, tox.score);
    }

    return comment;
  }

  @Post(':id/vote')
  @UseGuards(JwtAuthGuard)
  async vote(
    @CurrentUser() user: JwtUser,
    @Param('id') commentId: string,
    @Body() dto: CommentVoteDto,
  ) {
    const comment = await this.prisma.comment.findFirst({
      where: { id: commentId, isRemoved: false },
    });
    if (!comment) throw new NotFoundException('Comment not found');

    const existing = await this.prisma.vote.findUnique({
      where: { userId_commentId: { userId: user.sub, commentId } },
    });

    let delta = 0;
    let myVote: VoteType | null = dto.type;

    if (!existing) {
      await this.prisma.vote.create({ data: { userId: user.sub, commentId, type: dto.type } });
      delta = dto.type === 'UP' ? 1 : -1;
    } else if (existing.type === dto.type) {
      await this.prisma.vote.delete({ where: { id: existing.id } });
      delta = dto.type === 'UP' ? -1 : 1;
      myVote = null;
    } else {
      await this.prisma.vote.update({ where: { id: existing.id }, data: { type: dto.type } });
      delta = dto.type === 'UP' ? 2 : -2;
    }

    const updated = await this.prisma.comment.update({
      where: { id: commentId },
      data: { score: { increment: delta } },
      select: { id: true, score: true },
    });

    return { ...updated, myVote };
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  async remove(@CurrentUser() user: JwtUser, @Param('id') id: string) {
    const comment = await this.prisma.comment.findUnique({ where: { id } });
    if (!comment) throw new NotFoundException('Comment not found');
    if (comment.authorId !== user.sub && user.role === 'MEMBER') {
      throw new ForbiddenException('You can only delete your own comments');
    }
    await this.prisma.comment.update({ where: { id }, data: { isRemoved: true } });
    return { ok: true };
  }
}
