import { Injectable } from '@angular/core';
import { ApiClientService } from './api-client.service';

export interface CraLine { id:number; date:string; type:string; libelle:string; quantite:number|string; taux:number|string; montant:number|string; seance_professeur_id?:number|null; }
export interface CraView { id:number; annee:number; mois:number; statut:string; montant_total:number|string; lignes:CraLine[]; facture?:any; commentaire_club?:string|null; updated_at?:string; notification_envoyee?:boolean; taux_horaire?:number; date_facturation_prevue?:string; date_facturation?:string|null; }
export interface CraMonth { annee:number; mois:number; statut:string; cra_id:number|null; }
export interface CraContext {
  saison:{id:number;nom:string;date_debut:string;date_fin:string};
  professeur_ids:number[];
  months:CraMonth[];
}

export interface CraAdminRow extends Omit<CraView, 'lignes'> { professeur: string; }
export interface CraSession { seance_id:number; date:string; heure_debut:string; duree_seance:number; label:string; alreadyLinked:boolean; }
export interface CraManualLine { date:string; type:string; libelle:string; quantite:number; taux:number; }
export interface CraReturn { commentaire:string; version?:string; modifications:{id:number;quantite:number;taux:number;date?:string;type?:string;libelle?:string}[]; suppressions:number[]; ajouts:CraManualLine[]; seances:{seance_id:number;quantite:number;taux:number}[]; }

@Injectable({providedIn:'root'})
export class CraApiService {
  constructor(private readonly api:ApiClientService){}
  adminList(){return this.api.GET<CraAdminRow[]>('/cra/admin/list');}
  adminGet(id:number){return this.api.GET<CraView>(`/cra/admin/${id}`);}
  adminSessions(id:number){return this.api.GET<CraSession[]>(`/cra/admin/${id}/sessions`);}
  adminSaveDraft(id:number,dto:CraReturn){return this.api.POST<CraView>(`/cra/admin/${id}/draft`,dto);}
  adminBill(id:number){return this.api.POST<CraView>(`/cra/admin/${id}/bill`,{});}
  adminValidate(id:number,dto:CraReturn){return this.api.POST<CraView>(`/cra/admin/${id}/validate`,dto);}
  adminReturn(id:number,dto:CraReturn){return this.api.POST<CraView>(`/cra/admin/${id}/return`,dto);}
  context(){return this.api.GET<CraContext>('/cra/me/context');}
  openMine(annee:number,mois:number){return this.api.POST<CraView>('/cra/me/open',{annee,mois});}
  get(id:number){return this.api.GET<CraView>(`/cra/${id}`);}
  addLine(id:number,line:{date:string;type:string;libelle:string;quantite:number;taux:number;version?:string}){return this.api.POST<CraView>(`/cra/${id}/lines`,line);}
  updateLine(id:number,lineId:number,quantite:number,taux:number,version?:string){return this.api.POST<CraView>(`/cra/${id}/lines/${lineId}`,{quantite,taux,version});}
  sessions(id:number){return this.api.GET<any[]>(`/cra/${id}/sessions`);}
  addSession(id:number,seance_id:number,quantite:number,taux:number,version?:string){return this.api.POST<CraView>(`/cra/${id}/sessions`,{seance_id,quantite,taux,version});}
  removeLine(id:number,lineId:number,version?:string){return this.api.POST<CraView>(`/cra/${id}/lines/${lineId}/delete`,{version});}
  noInvoice(id:number){return this.api.POST<any>('/cra/'+id+'/no-invoice',{});}
  invoice(id:number,dto:{document_id:number;numero?:string|null;date_facture:string}){return this.api.POST<any>(`/cra/${id}/invoice`,dto);}
  validate(id:number,version?:string){return this.api.POST<CraView>(`/cra/${id}/validate`,{version});}
}
