import { Controller, Get, Module, Query } from '@nestjs/common';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { PrismaService } from '../database/prisma.service';

class SearchTagsDto {
  @IsOptional()
  @IsString()
  @MaxLength(50)
  q?: string;
}

@Controller('tags')
export class TagsController {
  constructor(private prisma: PrismaService) {}

  @Get()
  search(@Query() query: SearchTagsDto) {
    const term = query.q?.normalize('NFKC').trim();
    if (!term) return [];
    return this.prisma.tag.findMany({
      where: { OR: [
        { name: { contains: term, mode: 'insensitive' } },
        { slug: { contains: term, mode: 'insensitive' } },
        { nameAr: { contains: term, mode: 'insensitive' } },
      ] },
      select: { id: true, slug: true, name: true, nameAr: true },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      take: 10,
    });
  }
}

@Module({ controllers: [TagsController] })
export class TagsModule {}
