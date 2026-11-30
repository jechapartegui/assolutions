/** Les identifiants historiques HelloAsso ne sont valables que pour UN projet.
 * Aucun fallback vers l'organisation d'un autre club. */
export function helloAssoEnabledForProject(projectId: number): boolean {
  const configured = Number(process.env.HELLOASSO_PROJECT_ID);
  return Number.isInteger(configured) && configured > 0 && configured === Number(projectId)
    && !!process.env.HELLOASSO_CLIENT_ID?.trim()
    && !!process.env.HELLOASSO_CLIENT_SECRET?.trim()
    && !!process.env.HELLOASSO_ORGANIZATION_SLUG?.trim();
}
