import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser, JwtUser } from '../common/decorators/current-user.decorator';
import { JwtAuthGuard, OptionalJwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CreatePostDto, UpdatePostDto, VoteDto } from './dto/posts.dto';
import { PostsService } from './posts.service';

@Controller('posts')
export class PostsController {
  constructor(private readonly postsSvc: PostsService) {}

  @Get()
  @UseGuards(OptionalJwtAuthGuard)
  list(
    @CurrentUser() user: JwtUser | undefined,
    @Query('page') page = '1',
    @Query('tag') tag?: string,
    @Query('category') category?: string,
    @Query('sort') sort: 'latest' | 'top' = 'latest',
  ) {
    const take = 20;
    const pageNum = Math.max(1, Number(page) || 1);
    const skip = (pageNum - 1) * take;
    return this.postsSvc.list({ skip, take, tag, category, sort, userId: user?.sub });
  }

  @Get(':id')
  @UseGuards(OptionalJwtAuthGuard)
  getOne(@CurrentUser() user: JwtUser | undefined, @Param('id') id: string) {
    return this.postsSvc.getById(id, user?.sub);
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  create(@CurrentUser() user: JwtUser, @Body() dto: CreatePostDto) {
    return this.postsSvc.create(user.sub, user.username, dto);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard)
  update(@CurrentUser() user: JwtUser, @Param('id') id: string, @Body() dto: UpdatePostDto) {
    return this.postsSvc.update(id, user.sub, user.role, dto);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  remove(@CurrentUser() user: JwtUser, @Param('id') id: string) {
    return this.postsSvc.remove(id, user.sub, user.role);
  }

  @Post(':id/vote')
  @UseGuards(JwtAuthGuard)
  vote(@CurrentUser() user: JwtUser, @Param('id') id: string, @Body() dto: VoteDto) {
    return this.postsSvc.vote(user.sub, id, dto.type);
  }

  @Post(':id/bookmark')
  @UseGuards(JwtAuthGuard)
  toggleBookmark(@CurrentUser() user: JwtUser, @Param('id') id: string) {
    return this.postsSvc.toggleBookmark(user.sub, id);
  }
}
