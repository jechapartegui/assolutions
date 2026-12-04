import { BadRequestException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';
import { IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

export type PaymentMode = 'MANUEL' | 'HELLOASSO';
export type HelloAssoCredentials = { organizationSlug:string; clientId:string; clientSecret:string };
export class ProjectPaymentDto {
  @IsIn(['MANUEL','HELLOASSO']) mode:PaymentMode;
  @IsOptional() @IsString() @MaxLength(200) @Matches(/^[a-zA-Z0-9_-]+$/) organizationSlug?:string;
  @IsOptional() @IsString() @MaxLength(500) clientId?:string;
  @IsOptional() @IsString() @MaxLength(1000) clientSecret?:string;
}

@Injectable()
export class ProjectPaymentService {
  constructor(private readonly db:DataSource) {}
  private async row(projectId:number, manager:EntityManager=this.db.manager, lock=false) {
    const [row]=await manager.query('SELECT id, paiement_mode, helloasso_organization_slug, helloasso_client_id, helloasso_client_secret_enc, helloasso_verified_at FROM project WHERE id=$1'+(lock?' FOR UPDATE':''),[projectId]);
    if(!row) throw new NotFoundException('PROJECT_NOT_FOUND');
    return row;
  }
  private legacy(projectId:number):HelloAssoCredentials|null {
    const id=Number(process.env.HELLOASSO_PROJECT_ID);
    const organizationSlug=process.env.HELLOASSO_ORGANIZATION_SLUG?.trim();
    const clientId=process.env.HELLOASSO_CLIENT_ID?.trim();
    const clientSecret=process.env.HELLOASSO_CLIENT_SECRET?.trim();
    return id>0 && id===projectId && organizationSlug && clientId && clientSecret ? {organizationSlug,clientId,clientSecret}:null;
  }
  private key():Buffer {
    const value=process.env.PAYMENT_CONFIG_ENCRYPTION_KEY?.trim() ?? '';
    if(!/^[a-fA-F0-9]{64}$/.test(value)) throw new ServiceUnavailableException('PAYMENT_CONFIG_ENCRYPTION_KEY_REQUIRED');
    return Buffer.from(value,'hex');
  }
  private encrypt(projectId:number, value:string):string {
    const iv=randomBytes(12);
    const cipher=createCipheriv('aes-256-gcm',this.key(),iv);
    cipher.setAAD(Buffer.from('helloasso:project:'+projectId));
    const data=Buffer.concat([cipher.update(value,'utf8'),cipher.final()]);
    return ['v1',iv.toString('base64url'),cipher.getAuthTag().toString('base64url'),data.toString('base64url')].join('.');
  }
  private decrypt(projectId:number, value:string):string {
    try {
      const [version,iv,tag,data]=value.split('.');
      if(version!=='v1') throw Error('version');
      const decipher=createDecipheriv('aes-256-gcm',this.key(),Buffer.from(iv,'base64url'));
      decipher.setAAD(Buffer.from('helloasso:project:'+projectId));
      decipher.setAuthTag(Buffer.from(tag,'base64url'));
      return Buffer.concat([decipher.update(Buffer.from(data,'base64url')),decipher.final()]).toString('utf8');
    }catch{throw new ServiceUnavailableException('HELLOASSO_CREDENTIALS_UNREADABLE');}
  }
  async mode(projectId:number,manager?:EntityManager):Promise<PaymentMode> {
    const row=await this.row(projectId,manager);
    return row.paiement_mode ?? (this.legacy(projectId)?'HELLOASSO':'MANUEL');
  }
  async status(projectId:number) {
    const row=await this.row(projectId);
    const legacy=row.paiement_mode==null?this.legacy(projectId):null;
    return {mode:row.paiement_mode ?? (legacy?'HELLOASSO':'MANUEL'),organizationSlug:row.helloasso_organization_slug ?? legacy?.organizationSlug ?? '',clientId:row.helloasso_client_id ?? legacy?.clientId ?? '',secretConfigured:!!row.helloasso_client_secret_enc || !!legacy,legacy:!!legacy,verifiedAt:row.helloasso_verified_at,environment:(['prod','production'].includes((process.env.HELLOASSO_ENV??'').toLowerCase())?'production':'sandbox')};
  }
  async credentials(projectId:number,forNewCheckout:boolean,manager?:EntityManager):Promise<HelloAssoCredentials> {
    const row=await this.row(projectId,manager);
    if(forNewCheckout && row.paiement_mode==='MANUEL') throw new BadRequestException('HELLOASSO_DISABLED');
    if(row.helloasso_organization_slug && row.helloasso_client_id && row.helloasso_client_secret_enc) return {organizationSlug:row.helloasso_organization_slug,clientId:row.helloasso_client_id,clientSecret:this.decrypt(projectId,row.helloasso_client_secret_enc)};
    const legacy=row.paiement_mode==null?this.legacy(projectId):null;
    if(legacy)return legacy;
    throw new ServiceUnavailableException('HELLOASSO_CONFIGURATION_REQUIRED');
  }
  async save(projectId:number,dto:ProjectPaymentDto,verify:(c:HelloAssoCredentials)=>Promise<void>) {
    await this.db.transaction(async manager=>{
      const row=await this.row(projectId,manager,true);
      const legacy=row.paiement_mode==null?this.legacy(projectId):null;
      const [pending]=await manager.query("SELECT COUNT(*)::int AS n FROM souscription WHERE project_id=$1 AND helloasso_checkout_intent_id IS NOT NULL AND statut NOT IN ('FINALISEE','ANNULEE')",[projectId]);
      if(dto.mode==='MANUEL'){
        if(legacy && pending.n>0)throw new BadRequestException('Enregistrez d’abord les identifiants HelloAsso pour conserver la confirmation des paiements en cours.');
        await manager.query("UPDATE project SET paiement_mode='MANUEL',date_maj=now() WHERE id=$1",[projectId]);
        return;
      }
      const organizationSlug=String(dto.organizationSlug??'').trim();
      const clientId=String(dto.clientId??'').trim();
      if(!/^[a-zA-Z0-9_-]{1,200}$/.test(organizationSlug)||!clientId)throw new BadRequestException('HELLOASSO_CONFIGURATION_INCOMPLETE');
      const previousSlug=row.helloasso_organization_slug ?? legacy?.organizationSlug;
      if(pending.n>0 && previousSlug && previousSlug!==organizationSlug)throw new BadRequestException('Impossible de changer d’organisation HelloAsso tant que des paiements sont en cours.');
      if(pending.n>0 && !previousSlug)throw new BadRequestException('Organisation précédente inconnue : contactez AsSolutions pour reprendre les paiements en cours.');
      const supplied=String(dto.clientSecret??'').trim();
      const clientSecret=supplied || (row.helloasso_client_secret_enc && row.helloasso_client_id===clientId ? this.decrypt(projectId,row.helloasso_client_secret_enc) : legacy?.clientId===clientId?legacy.clientSecret:'');
      if(!clientSecret)throw new BadRequestException('HELLOASSO_SECRET_REQUIRED');
      const encrypted=this.encrypt(projectId,clientSecret);
      await verify({organizationSlug,clientId,clientSecret});
      await manager.query("UPDATE project SET paiement_mode='HELLOASSO',helloasso_organization_slug=$2,helloasso_client_id=$3,helloasso_client_secret_enc=$4,helloasso_verified_at=now(),date_maj=now() WHERE id=$1",[projectId,organizationSlug,clientId,encrypted]);
    });
    return this.status(projectId);
  }
}
