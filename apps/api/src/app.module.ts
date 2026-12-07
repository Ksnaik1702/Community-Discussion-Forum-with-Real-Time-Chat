import { Controller, Get, Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { CategoriesModule } from './categories/categories.module';
import { ChatModule } from './chat/chat.module';
import { CommentsModule } from './comments/comments.module';
import { FilesModule } from './files/files.module';
import { JobsModule } from './jobs/jobs.module';
import { ModerationModule } from './moderation/moderation.module';
import { NotifyModule } from './notify/notify.module';
import { PostsModule } from './posts/posts.module';
import { PrismaModule } from './prisma/prisma.module';
import { SearchModule } from './search/search.module';
import { UsersModule } from './users/users.module';

@Controller('health')
class HealthController {
  @Get()
  check() {
    return { ok: true, service: 'community-api', timestamp: new Date().toISOString() };
  }
}

@Module({
  imports: [
    PrismaModule,
    SearchModule,
    NotifyModule,
    JobsModule,
    AuthModule,
    UsersModule,
    CategoriesModule,
    PostsModule,
    CommentsModule,
    ChatModule,
    ModerationModule,
    FilesModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
