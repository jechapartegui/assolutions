import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges } from '@angular/core';
import { dateInputValue, EvaluationPreuveMedicale, PreuveMedicale, TypeLicence } from '@shared/index';
import { DossierPersonneApiService } from '../../services/dossier-personne-api.service';
import { ErrorService } from '../../services/error.service';

type ProofType = 'QS_SPORT' | 'CERTIFICAT';

@Component({
  selector: 'app-medical-proof-editor',
  templateUrl: './medical-proof-editor.component.html',
  styleUrls: ['./medical-proof-editor.component.css', '../../action-buttons.css'],
  standalone: false,
})
export class MedicalProofEditorComponent implements OnChanges {
  @Input({ required: true }) personId = 0;
  @Input({ required: true }) seasonId = 0;
  @Input() licenceType: TypeLicence = 'LOISIR';
  @Input() showHistory = true;
  @Output() evaluationChange = new EventEmitter<EvaluationPreuveMedicale>();

  readonly qsQuestions = [
    'Un membre de votre famille est-il décédé subitement d’une cause cardiaque ou inexpliquée ?',
    'Avez-vous ressenti une douleur dans la poitrine, des palpitations, un essoufflement inhabituel ou un malaise ?',
    'Avez-vous eu un épisode de respiration sifflante (asthme) ?',
    'Avez-vous eu une perte de connaissance ?',
    'Avez-vous arrêté le sport pendant 30 jours ou plus pour des raisons de santé sans reprendre avec l’accord d’un médecin ?',
    'Avez-vous débuté un traitement médical de longue durée, hors contraception et désensibilisation aux allergies ?',
    'Ressentez-vous une douleur, un manque de force ou une raideur à la suite d’un problème osseux, articulaire ou musculaire survenu durant les 12 derniers mois ?',
    'Votre pratique sportive a-t-elle été interrompue pour des raisons de santé ?',
    'Pensez-vous avoir besoin d’un avis médical pour poursuivre votre pratique sportive ?',
  ];
  qsAnswers: Array<boolean | null> = Array(this.qsQuestions.length).fill(null);

  private fetching = false;
  private busy = false;
  private reloadVersion = 0;
  private fileReadVersion = 0;
  ready = false;
  loadFailed = false;
  proofs: PreuveMedicale[] = [];
  evaluation: EvaluationPreuveMedicale | null = null;
  formType: ProofType | null = null;
  date = dateInputValue(new Date());
  doctorName = '';
  rpps = '';
  comment = '';
  selectedFileName = '';
  selectedMimeType = '';
  selectedDataUrl = '';

  constructor(private readonly api: DossierPersonneApiService) {}

  async ngOnChanges(changes: SimpleChanges): Promise<void> {
    if (changes['personId'] || changes['seasonId']) {
      this.resetForm();
      this.proofs = [];
      this.evaluation = null;
    }
    if (changes['personId'] || changes['seasonId'] || changes['licenceType']) await this.reload();
  }

  get loading(): boolean { return this.fetching || this.busy; }
  get qsComplete(): boolean { return this.qsAnswers.every(x => x !== null); }
  get qsNegative(): boolean { return this.qsComplete && this.qsAnswers.every(x => x === false); }
  get qsHasPositive(): boolean { return this.qsAnswers.some(x => x === true); }

  // A positive attestation counts as already completed, even when the medical
  // situation is not eligible until a certificate is supplied.
  get currentSeasonQs(): PreuveMedicale | null {
    const matches = (proof: PreuveMedicale | null | undefined): proof is PreuveMedicale =>
      !!proof && proof.type_preuve === 'QS_SPORT' && proof.valide
        && Number(proof.saison_id) === Number(this.seasonId);
    return this.proofs.find(matches)
      ?? (matches(this.evaluation?.qs_sport) ? this.evaluation!.qs_sport : null);
  }

  get canAddQs(): boolean { return this.ready && !this.loading && !this.currentSeasonQs; }

  get canSave(): boolean {
    if (!this.ready || this.loading || !this.personId || !this.seasonId || !this.date) return false;
    if (this.formType === 'QS_SPORT') return !this.currentSeasonQs && this.qsComplete;
    if (this.formType === 'CERTIFICAT') return !!this.selectedDataUrl && !!this.doctorName.trim() && !!this.rpps.trim();
    return false;
  }

  openForm(type: ProofType): void {
    if (!this.ready || this.loading || this.formType || (type === 'QS_SPORT' && !this.canAddQs)) return;
    this.resetForm();
    this.formType = type;
  }

  cancelForm(): void {
    if (!this.loading) this.resetForm();
  }

  setQsAnswer(index: number, value: boolean): void {
    if (this.formType === 'QS_SPORT' && !this.loading) this.qsAnswers[index] = value;
  }

  async reload(): Promise<void> {
    const version = ++this.reloadVersion;
    this.ready = false;
    this.loadFailed = false;
    if (!this.personId || !this.seasonId) {
      this.fetching = false;
      return;
    }
    this.fetching = true;
    try {
      const [proofs, evaluation] = await Promise.all([
        this.api.listMedicalProofs(this.personId, this.seasonId),
        this.api.evaluateMedicalProof(this.personId, this.seasonId, this.licenceType),
      ]);
      if (version !== this.reloadVersion) return;
      this.proofs = proofs ?? [];
      this.evaluation = evaluation;
      this.ready = true;
      if (this.formType === 'QS_SPORT' && this.currentSeasonQs) this.resetForm();
      this.evaluationChange.emit(evaluation);
    } catch (error) {
      if (version !== this.reloadVersion) return;
      this.loadFailed = true;
      this.emitError('Charger la situation médicale', error);
    } finally { if (version === this.reloadVersion) this.fetching = false; }
  }

  async onFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file || this.formType !== 'CERTIFICAT' || this.loading) return;
    this.clearFile();
    if (!(file.type === 'application/pdf' || file.type.startsWith('image/')) || file.size > 10 * 1024 * 1024) {
      input.value = '';
      this.emitError('Ajouter le justificatif', new Error('Le fichier doit être un PDF ou une image de 10 Mo maximum.'));
      return;
    }
    const version = ++this.fileReadVersion;
    try {
      const data = await this.readDataUrl(file);
      if (version !== this.fileReadVersion) return;
      this.selectedFileName = file.name;
      this.selectedMimeType = file.type || 'application/octet-stream';
      this.selectedDataUrl = data;
    } catch (error) {
      if (version === this.fileReadVersion) {
        this.clearFile(input);
        this.emitError('Ajouter le justificatif', error);
      }
    }
  }

  clearFile(input?: HTMLInputElement): void {
    ++this.fileReadVersion;
    this.selectedFileName = '';
    this.selectedMimeType = '';
    this.selectedDataUrl = '';
    if (input) input.value = '';
  }

  async save(): Promise<void> {
    const type = this.formType;
    if (!type || !this.canSave) return;
    const personId = this.personId, seasonId = this.seasonId, date = this.date;
    const qsNegative = this.qsNegative, doctorName = this.doctorName.trim(), rpps = this.rpps.trim();
    const comment = this.comment.trim(), mime = this.selectedMimeType, data = this.selectedDataUrl;
    this.busy = true;
    try {
      let documentId: number | null = null;
      if (type === 'CERTIFICAT') {
        const document = await this.api.saveDocument({
          personne_id: personId, typedoc: 'CERTIFICAT_MEDICAL', titre: `Certificat médical du ${date}`,
          mimetype: mime, data_base64: data, date_document: date,
        });
        documentId = document.id;
      }
      await this.api.saveMedicalProof({
        personne_id: personId, saison_id: seasonId, type_preuve: type, date_document: date,
        qs_reponses_negatives: type === 'QS_SPORT' ? qsNegative : null,
        valable_competition: type === 'CERTIFICAT',
        medecin_nom: type === 'CERTIFICAT' ? doctorName : null,
        medecin_rpps: type === 'CERTIFICAT' ? rpps : null,
        document_id: documentId, commentaire: comment || null,
      });
      if (this.personId === personId && this.seasonId === seasonId) {
        this.resetForm();
        await this.reload();
      }
    } catch (error) {
      this.emitError('Enregistrer la situation médicale', error);
      if (type === 'QS_SPORT' && this.personId === personId && this.seasonId === seasonId) {
        // Another tab may have saved first, or a request may have succeeded
        // before losing its response. Refresh before allowing a new attempt.
        await this.reload();
      }
    } finally { this.busy = false; }
  }

  async cancelQs(): Promise<void> {
    const proof = this.currentSeasonQs;
    if (!proof || !this.ready || this.loading || this.formType) return;
    if (!window.confirm($localize`:@@medical.confirmCancel:Annuler le QS Sport de cette saison ? Il restera dans l’historique, mais ne sera plus valable.`)) return;
    const personId = this.personId, seasonId = this.seasonId;
    this.busy = true;
    try {
      await this.api.cancelQs(personId, seasonId, proof.id);
    } catch (error) {
      this.emitError('Annuler le QS Sport', error);
    } finally {
      if (this.personId === personId && this.seasonId === seasonId) await this.reload();
      this.busy = false;
    }
  }

  qsResultLabel(proof: PreuveMedicale): string {
    return proof.qs_reponses_negatives === true
      ? $localize`:@@medical.qsValidated:Attestation validée`
      : $localize`:@@medical.qsPositive:Réponse positive`;
  }

  proofLabel(proof: PreuveMedicale): string {
    if (proof.type_preuve === 'QS_SPORT') return proof.qs_reponses_negatives === true
      ? $localize`:@@medical.proofNegative:Attestation QS Sport — toutes réponses NON`
      : $localize`:@@medical.proofPositive:QS Sport — certificat requis`;
    return $localize`:@@medical.certificate:Certificat médical`;
  }

  proofStatus(proof: PreuveMedicale): string {
    if (!proof.valide) return $localize`:@@medical.archived:Archivé`;
    if (proof.type_preuve === 'QS_SPORT') return Number(proof.saison_id) === Number(this.seasonId)
      ? $localize`:@@medical.currentSeason:Saison en cours` : $localize`:@@medical.otherSeason:Autre saison`;
    return $localize`:@@medical.active:Actif`;
  }

  private resetForm(): void {
    this.formType = null;
    this.date = dateInputValue(new Date());
    this.qsAnswers = Array(this.qsQuestions.length).fill(null);
    this.doctorName = '';
    this.rpps = '';
    this.comment = '';
    this.clearFile();
  }
  private readDataUrl(file:File):Promise<string>{return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result??''));r.onerror=()=>reject(new Error('Lecture du fichier impossible'));r.readAsDataURL(file);});}
  private emitError(label:string,error:any):void { const message=error?.error?.message??error?.message??'Une erreur est survenue'; ErrorService.instance.emitChange(ErrorService.instance.CreateError(label,Array.isArray(message)?message.join(' · '):String(message))); }
}
