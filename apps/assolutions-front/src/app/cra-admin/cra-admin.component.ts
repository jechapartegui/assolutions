import { Component, OnInit } from '@angular/core';
import { estJourneeEntiere } from '@shared/lib/seance.interface';
import { CraAdminRow, CraApiService, CraLine, CraManualLine, CraReturn, CraSession, CraView } from '../../services/cra-api.service';

type DraftLine = Omit<CraLine, 'quantite'|'taux'> & { quantite:number|null; taux:number|null; sessionId?:number };

@Component({selector:'app-cra-admin',templateUrl:'./cra-admin.component.html',styleUrls: ['../../workspace-ui.css', '../../cra-ui.css', './cra-admin.component.css', '../../action-buttons.css'],standalone:false})
export class CraAdminComponent implements OnInit {
  readonly estJourneeEntiere = estJourneeEntiere;
  rows:CraAdminRow[]=[];
  search='';
  statusFilter='';
  get filteredRows():CraAdminRow[]{
    const normalize=(value:string)=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
    const words=normalize(this.search).trim().split(/\s+/).filter(Boolean);
    return this.rows.filter(row=>(!this.statusFilter||row.statut===this.statusFilter)&&words.every(word=>normalize(row.professeur).includes(word)));
  }
  get selectedProfessor(){return this.rows.find(row=>row.id===this.selected?.id)?.professeur??'';}
  statusClass(s:string){return s==='VALIDE_CLUB'||s==='FACTURE'?'is-success':s==='SOUMIS'?'is-info':s==='BROUILLON'?'is-warning':'is-light';}
  selected:CraView|null=null;
  loading=true;
  opening=false;
  saving=false;
  editing=false;
  reviewComment='';
  error='';
  success='';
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
    if((this.hasChanges || this.reviewComment !== (this.selected?.commentaire_club || '')) && !confirm('Abandonner les corrections non enregistrées ?'))return;
    this.opening=true;this.error='';this.success='';this.notificationWarning=false;
    try{this.setSelected(await this.api.adminGet(row.id));}
    catch(error:any){this.error=error?.message||'Impossible de charger le CRA.';}
    finally{this.opening=false;}
    if(this.selected?.id===row.id && this.canEdit) await this.startEdit();
  }

  private setSelected(cra:CraView){
    this.selected=cra;this.reviewComment=cra.commentaire_club||'';
    this.editing=false;this.draft=[];this.sessions=[];this.selectedSessionId=null;this.sessionError='';
  }

  get canEdit(){return !!this.selected && ['BROUILLON','SOUMIS'].includes(this.selected.statut);}

  async startEdit(){
    if(!this.selected||!this.canEdit||this.saving||this.opening||this.editing)return;
    this.draft=this.selected.lignes.map(l=>({...l,quantite:Number(l.quantite),taux:Number(l.taux)}));
    this.editing=true;this.error='';this.sessionError='';this.nextDraftId=-1;
    this.manual={date:this.periodMax,type:'PRESTATION',libelle:'',quantite:1,taux:0};
    this.sessionQty=1;this.sessionRate=Number(this.selected.taux_horaire ?? 0);
    this.loadingSessions=true;
    try{this.sessions=await this.api.adminSessions(this.selected.id);}
    catch(error:any){this.sessionError=error?.message||'Impossible de charger les séances.';}
    finally{this.loadingSessions=false;}
  }

  cancelEdit(){
    if(this.saving||this.loadingSessions)return;
    this.editing=false;this.draft=[];this.sessions=[];this.selectedSessionId=null;this.error='';this.reviewComment=this.selected?.commentaire_club||'';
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
  isManual(l:DraftLine):boolean {return l.type!=='SEANCE' && l.seance_professeur_id==null && !l.sessionId;}
  private metadataChanged(l:DraftLine, old:CraLine):boolean {
    return this.isManual(l) && (l.date!==old.date || l.type!==old.type || l.libelle!==old.libelle);
  }
  private lineChanged(l:DraftLine, old:CraLine):boolean {
    return Number(old.quantite)!==l.quantite || Number(old.taux)!==l.taux || this.metadataChanged(l,old);
  }
  get validDraft(){
    return this.draft.every(l=>{
      const original=this.selected?.lignes.find(x=>x.id===l.id);
      if(original && !this.lineChanged(l,original)) return true;
      return this.validAmount(l.quantite,l.taux) && (!this.isManual(l) || (!!l.libelle.trim() && l.libelle.length<=255 && ['PRESTATION','FRAIS','REDUCTION'].includes(l.type) && l.date>=this.periodMin && l.date<=this.periodMax));
    });
  }
  get availableSessions(){
    return this.sessions.filter(s=>!s.alreadyLinked&&!this.draft.some(l=>l.sessionId===s.seance_id));
  }
  chooseSession(id:number|null){
    this.selectedSessionId=id;
    const session=this.sessions.find(s=>s.seance_id===id);
    if(session)this.sessionQty=estJourneeEntiere(session) ? null : Number((Number(session.duree_seance)/60).toFixed(2));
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
    if(old&&!this.lineChanged(l,old))return Number(old.montant);
    const sign=l.type==='REDUCTION'?-1:1;
    return Number((sign*Number(Number(l.quantite||0).toFixed(2))*Number(Number(l.taux||0).toFixed(2))).toFixed(2));
  }
  get draftTotal(){return this.draft.reduce((sum,l)=>sum+Math.round(this.lineAmount(l)*100),0)/100;}
  get hasChanges(){
    return this.editing&&!!this.selected&&(this.draft.length!==this.selected.lignes.length||this.draft.some(l=>{
      const old=this.selected!.lignes.find(x=>x.id===l.id);
      return !old||this.lineChanged(l,old);
    }));
  }

  private reviewPayload(cra:CraView):CraReturn {
    const modifications=this.editing?this.draft.filter(l=>{
      const old=cra.lignes.find(x=>x.id===l.id);
      return !!old && this.lineChanged(l,old);
    }).map(l=>{
      const old=cra.lignes.find(x=>x.id===l.id)!;
      return {id:l.id,quantite:Number(l.quantite),taux:Number(l.taux),...(this.metadataChanged(l,old)?{date:l.date,type:l.type,libelle:l.libelle.trim()}:{})};
    }):[];
    const suppressions=this.editing?cra.lignes.filter(l=>!this.draft.some(d=>d.id===l.id)).map(l=>l.id):[];
    const ajouts=this.editing?this.draft.filter(l=>l.id<0&&!l.sessionId).map(l=>({date:l.date,type:l.type,libelle:l.libelle.trim(),quantite:Number(l.quantite),taux:Number(l.taux)})):[];
    const seances=this.editing?this.draft.filter(l=>l.id<0&&!!l.sessionId).map(l=>({seance_id:l.sessionId!,quantite:Number(l.quantite),taux:Number(l.taux)})):[];
    return {commentaire:this.reviewComment,version:cra.updated_at,modifications,suppressions,ajouts,seances};
  }

  async saveDraft(){
    if(this.selected?.statut!=='BROUILLON'||!this.editing||this.saving||this.opening||this.loadingSessions||!this.validDraft)return;
    const cra=this.selected;
    this.saving=true;this.error='';this.success='';
    try{
      this.setSelected(await this.api.adminSaveDraft(cra.id,this.reviewPayload(cra)));
      await this.reload();
      this.success=$localize`:@@cra.draft.saved:Brouillon enregistré. Le professeur peut le compléter et le soumettre.`;
    }catch(error:any){this.error=error?.message||'Impossible d’enregistrer le brouillon. Si le CRA a été modifié, rechargez-le.';}
    finally{this.saving=false;}
    if(this.success && this.selected?.statut==='BROUILLON')await this.startEdit();
  }

  get billingDate():string {
    const cra=this.selected;
    if(!cra)return '';
    return cra.date_facturation_prevue || `${cra.annee+(cra.mois===12?1:0)}-${String(cra.mois===12?1:cra.mois+1).padStart(2,'0')}-01`;
  }

  async bill(){
    if(this.selected?.statut!=='VALIDE_CLUB'||this.saving||this.opening||this.loadingSessions)return;
    const cra=this.selected;
    const date=this.billingDate.split('-').reverse().join('/');
    if(!confirm($localize`:@@cra.billing.confirm:Facturer le CRA #${cra.id} au ${date} pour ${this.money(cra.montant_total)} ? Vérifiez qu’aucun flux financier n’a déjà été créé manuellement. Aucun paiement ne sera exécuté.`))return;
    this.saving=true;this.error='';this.success='';this.notificationWarning=false;
    try{
      this.setSelected(await this.api.adminBill(cra.id));
      this.success=$localize`:@@cra.billing.success:CRA facturé. Le flux financier a été créé, sans déclencher de paiement.`;
      await this.reload();
    }catch(error:any){
      this.error=error?.message||'Impossible de facturer le CRA. Actualisez son état avant de réessayer.';
    }finally{this.saving=false;}
  }

  async validate(){await this.review(true);}
  async returnForCorrection(){await this.review(false);}

  private async review(validate:boolean){
    if(this.selected?.statut!=='SOUMIS'||this.saving||this.opening||this.loadingSessions||(this.editing&&!this.validDraft))return;
    const message=validate
      ? (this.hasChanges?'Enregistrer les corrections et valider définitivement ce CRA ?':'Valider définitivement ce CRA ?')
      : (this.hasChanges?'Enregistrer les corrections et renvoyer le CRA au professeur ?':'Renvoyer ce CRA au professeur pour correction ?');
    if(!confirm(message))return;
    const cra=this.selected;
    const dto=this.reviewPayload(cra);
    this.saving=true;this.error='';this.notificationWarning=false;
    try{
      const result=validate?await this.api.adminValidate(cra.id,dto):await this.api.adminReturn(cra.id,dto);
      this.setSelected(result);
      this.notificationWarning=result.notification_envoyee===false;
      await this.reload();
    }catch(error:any){this.error=error?.message||(validate?'Impossible de valider le CRA.':'Impossible de renvoyer le CRA.');}
    finally{this.saving=false;}
  }
  money(v:any){return Number(v||0).toLocaleString('fr-FR',{style:'currency',currency:'EUR'});}
  status(s:string){return s==='SOUMIS'?'À valider':s==='VALIDE_CLUB'?'Validé club':s==='FACTURE'?'Facturé':s==='BROUILLON'?'Brouillon':s;}
}
