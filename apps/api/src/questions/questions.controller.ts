import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { AuthGuard, CurrentUser } from '../auth/auth.guard';
import { User } from '../models';
import { CreateAnswerDto, CreateQuestionDto, ListQuestionsQuery, VoteDto } from './questions.dto';
import { QuestionsService } from './questions.service';

@Controller()
export class QuestionsController {
  constructor(private questions: QuestionsService) {}

  // ----- questions -----

  @Get('users/:userId/questions')
  @UseGuards(AuthGuard)
  listByUser(@Param('userId') userId: string, @Query() query: ListQuestionsQuery, @CurrentUser() user: User) {
    return this.questions.listByUser(userId, query, user);
  }

  @Get('questions')
  list(@Query() query: ListQuestionsQuery) {
    return this.questions.list(query);
  }

  @Get('questions/:id')
  get(@Param('id') id: string) {
    return this.questions.get(id);
  }

  @Get('questions/:id/viewer')
  @UseGuards(AuthGuard)
  viewer(@Param('id') id: string, @CurrentUser() user: User) {
    return this.questions.viewer(id, user);
  }

  @Post('questions')
  @UseGuards(AuthGuard)
  create(@Body() dto: CreateQuestionDto, @CurrentUser() user: User) {
    return this.questions.create(dto, user);
  }

  @Post('questions/:id/vote')
  @UseGuards(AuthGuard)
  voteQuestion(@Param('id') id: string, @Body() dto: VoteDto, @CurrentUser() user: User) {
    return this.questions.voteQuestion(id, dto.value, user);
  }

  // ----- answers -----

  @Post('questions/:id/answers')
  @UseGuards(AuthGuard)
  answer(@Param('id') id: string, @Body() dto: CreateAnswerDto, @CurrentUser() user: User) {
    return this.questions.addAnswer(id, dto, user);
  }

  @Post('answers/:id/vote')
  @UseGuards(AuthGuard)
  voteAnswer(@Param('id') id: string, @Body() dto: VoteDto, @CurrentUser() user: User) {
    return this.questions.voteAnswer(id, dto.value, user);
  }

  @Post('answers/:id/accept')
  @UseGuards(AuthGuard)
  accept(@Param('id') id: string, @CurrentUser() user: User) {
    return this.questions.acceptAnswer(id, user);
  }
}
