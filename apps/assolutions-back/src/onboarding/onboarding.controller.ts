import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';

import { Public } from '../common/decorators/public.decorator';
import { BootstrapClubDto, InviteOnboardingProfessorDto } from './onboarding.dto';
import { ProjectId } from '../common/decorators/project-id.decorator';
import { ProjectAdminGuard } from '../common/guards/project-admin.guard';
import { OnboardingService } from './onboarding.service';

@Controller('onboarding')
export class OnboardingController {
  constructor(private readonly service: OnboardingService) {}

  @Public()
  @Post('bootstrap')
  bootstrap(@Body() dto: BootstrapClubDto) {
    return this.service.bootstrap(dto);
  }

  @UseGuards(ProjectAdminGuard)
  @Post('invite-professor')
  inviteProfessor(@ProjectId() projectId: number, @Body() dto: InviteOnboardingProfessorDto) {
    return this.service.inviteProfessor(projectId, dto);
  }

  @UseGuards(ProjectAdminGuard)
  @Get('status')
  status(@ProjectId() projectId: number) {
    return this.service.getStatus(projectId);
  }

  @UseGuards(ProjectAdminGuard)
  @Post('default-bank')
  createDefaultBank(@ProjectId() projectId: number) {
    return this.service.createDefaultBank(projectId);
  }
}
