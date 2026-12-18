import {
  Body,
  Controller,
  Get,
  Header,
  Module,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Public } from '../common/decorators/public.decorator';
import { AuthModule } from '../auth/auth.module';
import { CalendrierModule } from '../calendrier/calendrier.module';
import { SuperAdminMaintenanceService } from './super-admin-maintenance.service';
import {
  SuperAdminAuthService,
  SuperAdminSessionGuard,
} from './super-admin-auth.service';
import { SuperAdminDataService } from './super-admin-data.service';

// @Public bypasses only the standard project JWT. All non-login endpoints use the dedicated guard.
@Public()
@Controller('super-admin')
class SuperAdminLoginController {
  constructor(private readonly auth: SuperAdminAuthService) {}
  @Post('login')
  @Header('Cache-Control', 'no-store')
  login(@Body() body: any) {
    return this.auth.login(body?.password, body?.otp);
  }
}
@Public()
@UseGuards(SuperAdminSessionGuard)
@Controller('super-admin')
class SuperAdminController {
  constructor(
    private readonly auth: SuperAdminAuthService,
    private readonly data: SuperAdminDataService,
    private readonly maintenance: SuperAdminMaintenanceService
  ) {}
  @Get('dashboard') @Header('Cache-Control', 'no-store') dashboard() {
    return this.data.dashboard();
  }
  @Get('tables') @Header('Cache-Control', 'no-store') tables() {
    return this.data.tables();
  }
  @Get('browse') @Header('Cache-Control', 'no-store') browse(@Query() q: any) {
    return this.data.browse(
      q.table,
      q.page,
      q.limit,
      q.search,
      q.sort,
      q.direction
    );
  }
  @Post('read') @Header('Cache-Control', 'no-store') read(@Body() body: any) {
    return this.data.read(body?.sql);
  }
  @Post('prepare-script') @Header('Cache-Control', 'no-store') prepareScript(
    @Req() req: any,
    @Body() body: any
  ) {
    return this.data.prepareScript(req.superAdminSession, body?.statements);
  }
  @Post('prepare-crud') @Header('Cache-Control', 'no-store') prepareCrud(
    @Req() req: any,
    @Body() body: any
  ) {
    return this.data.prepareCrud(req.superAdminSession, body);
  }
  @Post('execute') @Header('Cache-Control', 'no-store') execute(
    @Req() req: any,
    @Body() body: any
  ) {
    return this.data.execute(req.superAdminSession, body);
  }
  @Get('maintenance') @Header('Cache-Control', 'no-store') actions() {
    return this.maintenance.actions();
  }
  @Post('maintenance') @Header('Cache-Control', 'no-store') runAction(
    @Req() req: any,
    @Body() body: any
  ) {
    return this.maintenance.execute(req.superAdminSession, body);
  }
  @Get('audit') @Header('Cache-Control', 'no-store') audit() {
    return this.auth.auditList();
  }
  @Get('integrity') @Header('Cache-Control', 'no-store') integrity() {
    return this.data.integrity();
  }
  @Get('favorites') @Header('Cache-Control', 'no-store') favorites() {
    return this.data.favorites();
  }
  @Post('favorites') @Header('Cache-Control', 'no-store') saveFavorite(
    @Body() body: any
  ) {
    return this.data.saveFavorite(body);
  }
  @Post('favorites/remove') @Header('Cache-Control', 'no-store') removeFavorite(
    @Body() body: any
  ) {
    return this.data.removeFavorite(body?.name);
  }
  @Post('logout') @Header('Cache-Control', 'no-store') logout(@Req() req: any) {
    return this.auth.logout(req.superAdminToken).then(() => ({ ok: true }));
  }
}
@Module({
  imports: [AuthModule, CalendrierModule],
  controllers: [SuperAdminLoginController, SuperAdminController],
  providers: [
    SuperAdminAuthService,
    SuperAdminDataService,
    SuperAdminSessionGuard,
    SuperAdminMaintenanceService,
  ],
})
export class SuperAdminModule {}
