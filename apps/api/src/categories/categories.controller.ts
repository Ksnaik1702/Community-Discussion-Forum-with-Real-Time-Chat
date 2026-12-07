import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { IsOptional, IsString, MinLength } from 'class-validator';
import { Roles } from '../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { PrismaService } from '../prisma/prisma.service';

class CreateCategoryDto {
  @IsString()
  @MinLength(2)
  name!: string;

  @IsOptional()
  @IsString()
  desc?: string;
}

class CreateTagDto {
  @IsString()
  @MinLength(2)
  name!: string;
}

function toSlug(input: string) {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

@Controller()
export class CategoriesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('categories')
  listCategories() {
    return this.prisma.category.findMany({
      orderBy: { name: 'asc' },
      include: { _count: { select: { posts: true } } },
    });
  }

  @Post('categories')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.MOD, Role.ADMIN)
  createCategory(@Body() dto: CreateCategoryDto) {
    const slug = toSlug(dto.name);
    return this.prisma.category.upsert({
      where: { slug },
      update: { name: dto.name, desc: dto.desc },
      create: { name: dto.name, slug, desc: dto.desc },
    });
  }

  @Get('tags')
  listTags() {
    return this.prisma.tag.findMany({
      orderBy: { name: 'asc' },
      include: { _count: { select: { posts: true } } },
    });
  }

  @Post('tags')
  @UseGuards(JwtAuthGuard)
  createTag(@Body() dto: CreateTagDto) {
    const slug = toSlug(dto.name);
    return this.prisma.tag.upsert({
      where: { slug },
      update: {},
      create: { name: dto.name.trim(), slug },
    });
  }
}
