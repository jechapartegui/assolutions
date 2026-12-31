import { Body, Controller, Get, Param, ParseIntPipe, Post, Req, UseGuards } from '@nestjs/common';
import { ProjectId } from '../common/decorators/project-id.decorator';
import { ProjectAdminGuard } from '../common/guards/project-admin.guard';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CreateLienGroupeDto, UpdateLienGroupeDto, UpdateGroupesForPersonneDto, UpdatePlanningGroupesDto } from './lien_groupe.dto';
import { LienGroupeService } from './lien_groupe.service';

@Controller('lien-groupe')
export class LienGroupeController {
  constructor(private readonly service: LienGroupeService) {}

  @UseGuards(JwtAuthGuard)
  @Get()
  list(@ProjectId() projectId: number) {
    return this.service.listForProject(projectId);
  }

  @UseGuards(JwtAuthGuard)
  @Get(':id')
  get(@Param('id', ParseIntPipe) id: number, @ProjectId() projectId: number) {
    return this.service.getForProject(id, projectId);
  }

  @UseGuards(JwtAuthGuard)
  @Post()
  create(@ProjectId() projectId: number, @Body() dto: CreateLienGroupeDto) {
    return this.service.create(dto, projectId);
  }

  @UseGuards(JwtAuthGuard, ProjectAdminGuard)
  @Post('updateGroupesForPersonne')
  updateGroupesForPersonne(@Req() req: { projectId: number }, @Body() dto: UpdateGroupesForPersonneDto) {
    return this.service.updateGroupesForPersonne(req.projectId, dto);
  }

  @UseGuards(JwtAuthGuard, ProjectAdminGuard)
  @Post('updatePlanningGroupes')
  updatePlanningGroupes(@Req() req: { projectId: number }, @Body() dto: UpdatePlanningGroupesDto) {
    return this.service.updatePlanningGroupes(req.projectId, dto);
  }

  // ✅ UPDATE via POST
  @UseGuards(JwtAuthGuard)
  @Post(':id/update')
  update(
    @Param('id', ParseIntPipe) id: number,
    @ProjectId() projectId: number,
    @Body() dto: UpdateLienGroupeDto,
  ) {
    return this.service.update(id, dto, projectId);
  }

  // ✅ DELETE via POST
  @UseGuards(JwtAuthGuard)
  @Post(':id/delete')
  remove(@Param('id', ParseIntPipe) id: number, @ProjectId() projectId: number) {
    return this.service.remove(id, projectId);
  }
  @UseGuards(JwtAuthGuard)
  @Post('by-cours')
  listGroupesByCoursId(@Body() body: { coursId: number[] }) {
    return this.service.listGroupesByCoursId(body.coursId);
  }
    @UseGuards(JwtAuthGuard)
  @Post('by-seance')
  listGroupesBySeanceId(@Body() body: { seanceId: number[] }) {
    return this.service.listGroupesBySeanceId(body.seanceId);
  }

  @UseGuards(JwtAuthGuard)
  @Post('by-personne')
  listGroupesByPersonneId(@Body() body: { personneId: number[] }) {
    return this.service.listGroupesByPersonneId(body.personneId);
  }

  @UseGuards(JwtAuthGuard)
  @Post('lienGroupeByPersonne')
  lienGroupeByPersonne(@Body() body: { personneId: number, saisonId: number }) {
    return this.service.lienGroupeByPersonne(body.personneId, body.saisonId);
  }


  @UseGuards(JwtAuthGuard)
  @Post('updateGroupesForSeance')
  updateGroupesForSeance(@ProjectId() projectId: number, @Body() body: { seanceId: number, groupeIds: number[] }) {
    const { seanceId, groupeIds } = body;
    return this.service.updateGroupesForSeance(seanceId, groupeIds, projectId);
  }

@Post('updateGroupesForCours')
updateGroupesForCours(
  @Body() body: { coursId: number; groupeIds: number[] },
) {


  const { coursId, groupeIds } = body;
  return this.service.updateGroupesForCours(coursId, groupeIds);
}

  @UseGuards(JwtAuthGuard)
  @Post(':objectId/:groupeId/:type/delete')
  removeidfromgroupe(
    @Param('objectId', ParseIntPipe) objectId: number,
    @Param('groupeId', ParseIntPipe) groupeId: number,
    @Param('type') type: string
  ) {
    return this.service.removeidfromgroupe(objectId, groupeId, type);
}
}

