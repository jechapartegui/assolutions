import { Body, Controller, Get, Param, ParseIntPipe, Post, Req, UseGuards } from '@nestjs/common';
import { ProjectId } from '../common/decorators/project-id.decorator';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { ProjectAdminGuard } from '../common/guards/project-admin.guard';
import { AddCraLigneDto, AddCraSeanceDto, FinalizeFactureDto, CraVersionDto, ReturnCraDto, UpdateCraLigneDto } from './cra.dto';
import { CraService } from './cra.service';

@Controller('cra')
@UseGuards(JwtAuthGuard)
export class CraController {
  constructor(private readonly service: CraService) {}

  @Get('me/context')
  context(@Req() req: any, @ProjectId() projectId: number) {
    return this.service.getProfessorContext(Number(req.user.id), projectId);
  }

  @Post('me/open')
  openMine(@Req() req: any, @ProjectId() projectId: number, @Body() dto: { annee: number; mois: number }) {
    return this.service.openMine(Number(req.user.id), projectId, Number(dto.annee), Number(dto.mois));
  }

  @UseGuards(ProjectAdminGuard)
  @Get('admin/list')
  adminList(@ProjectId() projectId: number) { return this.service.listAdmin(projectId); }

  @UseGuards(ProjectAdminGuard)
  @Get('admin/:id')
  adminGet(@Param('id', ParseIntPipe) id:number,@ProjectId() projectId:number) { return this.service.getAdmin(id,projectId); }

  @UseGuards(ProjectAdminGuard)
  @Get('admin/:id/sessions')
  adminSessions(@Param('id', ParseIntPipe) id: number, @ProjectId() projectId: number) { return this.service.adminAvailableSessions(id, projectId); }

  @UseGuards(ProjectAdminGuard)
  @Post('admin/:id/draft')
  adminSaveDraft(@Param('id', ParseIntPipe) id:number,@ProjectId() projectId:number,@Body() dto:ReturnCraDto) { return this.service.clubSaveDraft(id,projectId,dto); }

  @UseGuards(ProjectAdminGuard)
  @Post('admin/:id/validate')
  adminValidate(@Param('id', ParseIntPipe) id:number,@ProjectId() projectId:number,@Body() dto: ReturnCraDto) { return this.service.clubValidate(id,projectId,dto); }

  @UseGuards(ProjectAdminGuard)
  @Post('admin/:id/return')
  adminReturn(@Param('id', ParseIntPipe) id:number,@ProjectId() projectId:number,@Body() dto: ReturnCraDto) { return this.service.clubReturn(id,projectId,dto); }

  @UseGuards(ProjectAdminGuard)
  @Post('admin/:id/bill')
  adminBill(@Param('id',ParseIntPipe) id:number,@ProjectId() projectId:number) {
    return this.service.adminBill(id,projectId);
  }

  @Get(':id')
  get(@Req() req: any, @Param('id', ParseIntPipe) id: number, @ProjectId() projectId: number) {
    return this.service.get(id, projectId, Number(req.user.id));
  }

  @Post(':id/lines')
  addLine(@Req() req: any, @Param('id', ParseIntPipe) id: number, @ProjectId() projectId: number, @Body() dto: AddCraLigneDto) {
    return this.service.addLine(id, dto, projectId, Number(req.user.id));
  }

  @Post(':id/lines/:lineId')
  updateLine(@Req() req: any, @Param('id', ParseIntPipe) id: number, @Param('lineId', ParseIntPipe) lineId: number, @ProjectId() projectId: number, @Body() dto: UpdateCraLigneDto) {
    return this.service.updateLine(id, lineId, dto, projectId, Number(req.user.id));
  }

  @Get(':id/sessions')
  sessions(@Req() req: any, @Param('id', ParseIntPipe) id: number, @ProjectId() projectId: number) {
    return this.service.availableSessions(id, projectId, Number(req.user.id));
  }

  @Post(':id/sessions')
  addSession(@Req() req: any, @Param('id', ParseIntPipe) id: number, @ProjectId() projectId: number, @Body() dto: AddCraSeanceDto) {
    return this.service.addSession(id, dto, projectId, Number(req.user.id));
  }

  @Post(':id/lines/:lineId/delete')
  removeLine(@Req() req: any, @Param('id', ParseIntPipe) id: number, @Param('lineId', ParseIntPipe) lineId: number, @ProjectId() projectId: number,@Body() dto:CraVersionDto) {
    return this.service.removeLine(id, lineId, projectId, Number(req.user.id),dto?.version);
  }

  @Post(':id/validate')
  validate(@Req() req: any, @Param('id', ParseIntPipe) id: number, @ProjectId() projectId: number,@Body() dto:CraVersionDto) {
    return this.service.validate(id, projectId, Number(req.user.id),dto?.version);
  }

  @Post(':id/no-invoice')
  noInvoice(@Req() req: any, @Param('id', ParseIntPipe) id: number, @ProjectId() projectId: number) {
    return this.service.finalizeWithoutInvoice(id, projectId, Number(req.user.id));
  }

  @Post(':id/invoice')
  invoice(@Req() req: any, @Param('id', ParseIntPipe) id: number, @ProjectId() projectId: number, @Body() dto: FinalizeFactureDto) {
    return this.service.finalizeInvoice(id, dto, projectId, Number(req.user.id));
  }
}
