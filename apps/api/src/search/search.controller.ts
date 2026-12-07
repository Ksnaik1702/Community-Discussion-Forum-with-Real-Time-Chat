import { Controller, Get, Query } from '@nestjs/common';
import { SearchService } from './search.service';

@Controller('search')
export class SearchController {
  constructor(private readonly searchSvc: SearchService) {}

  @Get('posts')
  searchPosts(@Query('q') q = '', @Query('tag') tag?: string, @Query('limit') limit = '25') {
    return this.searchSvc.searchPosts(q, tag, Math.min(50, Math.max(1, Number(limit) || 25)));
  }
}
