import { Module } from '@nestjs/common';

import { HelloAssoModule } from '../helloasso/helloasso.module';
import { AccessControlModule } from '../common/access-control.module';
import { MessageModule } from '../message/message.module';
import { OnboardingController } from './onboarding.controller';
import { OnboardingService } from './onboarding.service';

@Module({
  imports: [AccessControlModule, MessageModule,HelloAssoModule],
  controllers: [OnboardingController],
  providers: [OnboardingService],
})
export class OnboardingModule {}
