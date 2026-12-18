import { Module } from '@nestjs/common';

import { HelloAssoConfigGuard } from './helloasso-config.guard';
import { ProjectPaymentService } from './project-payment-mode';
import { HelloAssoService } from './helloasso.service';

@Module({
  providers: [HelloAssoService, HelloAssoConfigGuard, ProjectPaymentService],
  exports: [HelloAssoService, ProjectPaymentService],
})
export class HelloAssoModule {}
