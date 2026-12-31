import { CommonModule } from '@angular/common';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { projectAccent } from '@shared/lib/onboarding-plan';
import { Project } from '@shared/lib/project.interface';
import { ProjectApiService } from '../../services/project-api.service';

@Component({
  selector: 'app-projets-publics',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './projets-publics.component.html',
  styleUrls: ['../../workspace-ui.css', '../../action-buttons.css', '../../public-workspace.css', './projets-publics.component.css'],
})
export class ProjetsPublicsComponent implements OnInit {
  private readonly projectApi = inject(ProjectApiService);
  projects: Project[] = [];
  search = '';
  loading = false;
  failed = false;

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading = true;
    this.failed = false;
    try {
      // The public endpoint filters out private and inactive projects server-side.
      this.projects = (await this.projectApi.listPublicProjects())
        .sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
    } catch {
      this.projects = [];
      this.failed = true;
    } finally {
      this.loading = false;
    }
  }

  accent(project: Project): string { return projectAccent(project.couleur); }

  get visibleProjects(): Project[] {
    const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const search = normalize(this.search.trim());
    return this.projects.filter(project => normalize([project.nom, project.activite ?? ''].join(' ')).includes(search));
  }
}
