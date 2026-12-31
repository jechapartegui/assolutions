import type { MailProjectEntity } from './mail_project.entity';

/** Modèles neutres, indépendants de tout autre club. Le mail de bienvenue
 * est également envoyé directement par le service de souscription. */
export function defaultMailProject(lang: string | null = 'fr'): Omit<MailProjectEntity, 'id'> {
  if (/^en(?:[-_]\w+)?$/i.test(lang ?? '')) return englishMailProject();
  const greeting = '<p>Bonjour,</p>';
  const footer = '<p>À bientôt,<br>L’équipe de votre association</p>';
  const row = '<li>{{DATE_SEANCE}} — {{SEANCE_NOM}} · {{HEURE_DEBUT}}–{{HEURE_FIN}} · {{LIEU}} · {{PRESENT}} {{ABSENT}}</li>';
  return {
    sujet_relance: 'Les prochaines séances',
    mail_relance: greeting + '<p>Voici les séances proposées. Merci de préciser vos disponibilités.</p><ul>[[' + row + ']]</ul>' + footer,
    sujet_annulation: 'Annulation : {{SEANCE_NOM}}',
    mail_annulation: greeting + '<p>La séance {{SEANCE_NOM}} du {{SEANCE_DATE}} est annulée.</p>' + footer,
    sujet_convocation: 'Convocation : {{SEANCE_NOM}}',
    mail_convocation: greeting + '<p>Merci de confirmer votre participation.</p><ul>[[' + row + ']]</ul>' + footer,
    sujet_essai: 'Votre séance d’essai',
    mail_essai: greeting + '<p>Nous vous confirmons votre séance d’essai. Contactez le club pour toute question.</p>' + footer,
    sujet_bienvenue: 'Bienvenue dans votre association !',
    mail_bienvenue: greeting + '<p>Votre inscription est confirmée. Retrouvez vos activités et les informations du club dans AsSolutions.</p>' + footer,
    sujet_serie_seance: '{{NOM_CHAMPIONNAT}} — calendrier',
    mail_serie_seance: greeting + '<p>Voici le calendrier de {{NOM_CHAMPIONNAT}}. Merci de renseigner vos disponibilités.</p><ul>[[' + row + ']]</ul>' + footer,
    mail_vide: greeting + footer,
  };
}

function englishMailProject(): Omit<MailProjectEntity, 'id'> {
  const greeting = '<p>Hello,</p>';
  const footer = '<p>See you soon,<br>Your club team</p>';
  const row = '<li>{{DATE_SEANCE}} — {{SEANCE_NOM}} · {{HEURE_DEBUT}}–{{HEURE_FIN}} · {{LIEU}} · {{PRESENT}} {{ABSENT}}</li>';
  return {
    sujet_relance: 'Upcoming sessions',
    mail_relance: greeting + '<p>Here are the upcoming sessions. Please indicate your availability.</p><ul>[[' + row + ']]</ul>' + footer,
    sujet_annulation: 'Cancelled: {{SEANCE_NOM}}',
    mail_annulation: greeting + '<p>The session {{SEANCE_NOM}} on {{SEANCE_DATE}} has been cancelled.</p>' + footer,
    sujet_convocation: 'Invitation: {{SEANCE_NOM}}',
    mail_convocation: greeting + '<p>Please confirm your participation.</p><ul>[[' + row + ']]</ul>' + footer,
    sujet_essai: 'Your trial session',
    mail_essai: greeting + '<p>Your trial session is confirmed. Contact your club if you have any questions.</p>' + footer,
    sujet_bienvenue: 'Welcome to your club!',
    mail_bienvenue: greeting + '<p>Your registration is confirmed. Find your activities and club information in AsSolutions.</p>' + footer,
    sujet_serie_seance: '{{NOM_CHAMPIONNAT}} — schedule',
    mail_serie_seance: greeting + '<p>Here is the {{NOM_CHAMPIONNAT}} schedule. Please indicate your availability.</p><ul>[[' + row + ']]</ul>' + footer,
    mail_vide: greeting + footer,
  };
}
