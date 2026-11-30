import { Component, OnInit } from '@angular/core';
import { CraAdminRow, CraApiService, CraLine, CraManualLine, CraSession, CraView } from '../../services/cra-api.service';

type DraftLine = Omit<CraLine, 'quantite'|'taux'> & { quantite:number|null; taux:number|null; sessionId?:number };

@Component({selector:'app-cra-admin',templateUrl:'./cra-admin.component.html',styleUrls:['./cra-admin.component.css'],standalone:false})
export class CraAdminComponent implements OnInit {
  rows:CraAdminRow[]=[];
  selected:CraView|null=null;
  loading=true;
  opening=false;
  saving=false;
  editing=false;
  reviewComment='';
  error='';
  notificationWarning=false;
  sessionError='';
  draft:DraftLine[]=[];
  sessions:CraSession[]=[];
  loadingSessions=false;
  selectedSessionId:number|null=null;
  sessionQty:number|null=1;
  sessionRate:number|null=0;
  manual:CraManualLine={date:'',type:'PRESTATION',libelle:'',quantite:1,taux:0};
  private nextDraftId=-1;

  constructor(private readonly api:CraApiService){}
  async ngOnInit(){await this.reload();}
  async reload(){
    this.loading=true;
    try{this.rows=await this.api.adminList();}
    catch(error:any){this.error=error?.message||'Impossible de charger les CRA.';}
    finally{this.loading=false;}
  }

  async open(row:CraAdminRow){
    if(this.saving||this.opening||this.loadingSessions)return;
    if(this.editing&&!confirm('Abandonner les corrections non envoyées ?'))return;
    this.opening=true;this.error='';this.notificationWarning=false;
    try{this.setSelected(await this.api.adminGet(row.id));}
    catch(error:any){this.error=error?.message||'Impossible de charger le CRA.';}
    finally{this.opening=false;}
  }

  private setSelected(cra:CraView){
    this.selected=cra;this.reviewComment=cra.commentaire_club||'';
    this.editing=false;this.draft=[];this.sessions=[];this.selectedSessionId=null;this.sessionError='';
  }

  async startEdit(){
    if(this.selected?.statut!=='SOUMIS'||this.saving||this.opening||this.editing)return;
    this.draft=this.selected.lignes.map(l=>({...l,quantite:Number(l.quantite),taux:Number(l.taux)}));
    this.editing=true;this.error='';this.sessionError='';this.nextDraftId=-1;
    this.manual={date:this.periodMax,type:'PRESTATION',libelle:'',quantite:1,taux:0};
    this.sessionQty=1;this.sessionRate=0;
    this.loadingSessions=true;
    try{this.sessions=await this.api.adminSessions(this.selected.id);}
    catch(error:any){this.sessionError=error?.message||'Impossible de charger les séances.';}
    finally{this.loadingSessions=false;}
  }

  cancelEdit(){
    if(this.saving||this.loadingSessions)return;
    this.editing=false;this.draft=[];this.sessions=[];this.selectedSessionId=null;this.error='';
  }

  get periodMin(){return this.selected?`${this.selected.annee}-${String(this.selected.mois).padStart(2,'0')}-01`:'';}
  get periodMax(){
    if(!this.selected)return '';
    const end=new Date(this.selected.annee,this.selected.mois,0),today=new Date();
    const d=end>today?today:end;
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  }
  validAmount(q:number|null,r:number|null):boolean {
    return q!==null&&r!==null&&Number.isFinite(q)&&Number.isFinite(r)&&q>=.01&&r>=0&&q<=99999999.99&&r<=99999999.99&&q*r<=9999999999.99;
  }
  get validDraft(){
    return this.draft.every(l=>{
      const original=this.selected?.lignes.find(x=>x.id===l.id);
      return !!original&&Number(original.quantite)===l.quantite&&Number(original.taux)===l.taux||this.validAmount(l.quantite,l.taux);
    });
  }
  get availableSessions(){
    return this.sessions.filter(s=>!s.alreadyLinked&&!this.draft.some(l=>l.sessionId===s.seance_id));
  }
  chooseSession(id:number|null){
    this.selectedSessionId=id;
    const session=this.sessions.find(s=>s.seance_id===id);
    if(session)this.sessionQty=Number((Number(session.duree_seance)/60).toFixed(2));
  }
  get canAddManual(){
    return this.validAmount(this.manual.quantite,this.manual.taux)&&!!this.manual.libelle.trim()&&this.manual.date>=this.periodMin&&this.manual.date<=this.periodMax;
  }
  addManual(){
    if(!this.editing||!this.canAddManual)return;
    this.draft=[...this.draft,{...this.manual,id:this.nextDraftId--,montant:0}];
    this.manual={date:this.periodMax,type:'PRESTATION',libelle:'',quantite:1,taux:0};
  }
  addSession(){
    const s=this.availableSessions.find(x=>x.seance_id===this.selectedSessionId);
    if(!this.editing||!s||!this.validAmount(this.sessionQty,this.sessionRate))return;
    this.draft=[...this.draft,{id:this.nextDraftId--,date:s.date,type:'SEANCE',libelle:s.label,quantite:this.sessionQty,taux:this.sessionRate,montant:0,sessionId:s.seance_id}];
    this.selectedSessionId=null;
  }
  removeDraft(id:number){
    this.draft=this.draft.filter(l=>l.id!==id);
  }
  lineAmount(l:DraftLine){
    const old=this.selected?.lignes.find(x=>x.id===l.id);
    if(old&&Number(old.quantite)===l.quantite&&Number(old.taux)===l.taux)return Number(old.montant);
    const sign=l.type==='REDUCTION'?-1:1;
    return Number((sign*Number(Number(l.quantite||0).toFixed(2))*Number(Number(l.taux||0).toFixed(2))).toFixed(2));
  }
  get draftTotal(){return this.draft.reduce((sum,l)=>sum+Math.round(this.lineAmount(l)*100),0)/100;}
  get hasChanges(){
    return this.editing&&!!this.selected&&(this.draft.length!==this.selected.lignes.length||this.draft.some(l=>{
      const old=this.selected!.lignes.find(x=>x.id===l.id);
      return !old||Number(old.quantite)!==l.quantite||Number(old.taux)!==l.taux;
    }));
  }

  async validate(){
    if(this.selected?.statut!=='SOUMIS'||this.saving||this.editing)return;
    this.saving=true;this.error='';
    try{this.setSelected(await this.api.adminValidate(this.selected.id,this.reviewComment));await this.reload();}
    catch(error:any){this.error=error?.message||'Impossible de valider le CRA.';}
    finally{this.saving=false;}
  }

  async returnForCorrection(){
    if(this.selected?.statut!=='SOUMIS'||this.saving||this.loadingSessions||this.editing&&!this.validDraft)return;
    if(!confirm(this.hasChanges?'Enregistrer les corrections et renvoyer le CRA au professeur ?':'Renvoyer ce CRA au professeur pour correction ?'))return;
    const cra=this.selected;
    const modifications=this.editing?this.draft.filter(l=>{
      const old=cra.lignes.find(x=>x.id===l.id);
      return !!old&&(Number(old.quantite)!==l.quantite||Number(old.taux)!==l.taux);
    }).map(l=>({id:l.id,quantite:Number(l.quantite),taux:Number(l.taux)})):[];
    const suppressions=this.editing?cra.lignes.filter(l=>!this.draft.some(d=>d.id===l.id)).map(l=>l.id):[];
    const ajouts=this.editing?this.draft.filter(l=>l.id<0&&!l.sessionId).map(l=>({date:l.date,type:l.type,libelle:l.libelle,quantite:Number(l.quantite),taux:Number(l.taux)})):[];
    const seances=this.editing?this.draft.filter(l=>l.id<0&&!!l.sessionId).map(l=>({seance_id:l.sessionId!,quantite:Number(l.quantite),taux:Number(l.taux)})):[];
    this.saving=true;this.error='';
    try{
      const returned=await this.api.adminReturn(cra.id,{commentaire:this.reviewComment,version:cra.updated_at,modifications,suppressions,ajouts,seances});
      this.setSelected(returned);
      this.notificationWarning=returned.notification_envoyee===false;
      await this.reload();
    }catch(error:any){this.error=error?.message||'Impossible de renvoyer le CRA.';}
    finally{this.saving=false;}
  }
  money(v:any){return Number(v||0).toLocaleString('fr-FR',{style:'currency',currency:'EUR'});}
  status(s:string){return s==='SOUMIS'?'À valider':s==='VALIDE_CLUB'?'Validé club':s==='FACTURE'?'Facturé':s==='BROUILLON'?'Brouillon':s;}
}
