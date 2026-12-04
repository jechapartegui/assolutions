import { Module } from '@nestjs/common';

import { HelloAssoModule } from '../helloasso/helloasso.module';
import { AuthModule } from '../auth/auth.module';
import { AdminProjectController } from './admin-project.controller';
import { AdminProjectService } from './admin-project.service';

@Module({
  imports: [AuthModule,HelloAssoModule],
  controllers: [AdminProjectController],
  providers: [AdminProjectService],
})
export class AdminProjectModule {}
