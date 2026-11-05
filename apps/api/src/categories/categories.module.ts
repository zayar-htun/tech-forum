import { Controller, Get, Module, Query } from '@nestjs/common';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { PrismaService } from '../database/prisma.service';

class SearchCategoriesDto {
  @IsOptional()
  @IsString()
  @MaxLength(50)
  q?: string;
}

@Controller('categories')
export class CategoriesController {
  constructor(private prisma: PrismaService) {}

  @Get()
  async list(@Query() query: SearchCategoriesDto) {
    const term = query.q?.normalize('NFKC').trim();
    const categories = await this.prisma.category.findMany({
      ...(term ? {
        where: { OR: [
          { name: { contains: term, mode: 'insensitive' as const } },
          { slug: { contains: term, mode: 'insensitive' as const } },
          { nameAr: { contains: term, mode: 'insensitive' as const } },
        ] },
        take: 10,
      } : {}),
      orderBy: { sortOrder: 'asc' },
      include: { _count: { select: { questions: { where: { isDeleted: false } } } } },
    });
    return categories.map(({ _count, ...c }) => ({ ...c, questionCount: _count.questions }));
  }
}

@Module({
  controllers: [CategoriesController],
})
export class CategoriesModule {}
