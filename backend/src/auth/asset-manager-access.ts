const allowed: Readonly<Record<string, readonly string[]>> = {
  AuthController: ['me', 'companies', 'switchCompany', 'renew'],
  CompanyController: ['get'],
  FixedAssetsController: ['list', 'listInventories', 'listInventoryArchives', 'report', 'photo', 'create', 'update', 'remove', 'officeResponsibles', 'setOfficeResponsible'],
};

export function isAssetManagerRouteAllowed(controller: string, handler: string): boolean {
  return Object.prototype.hasOwnProperty.call(allowed, controller) && allowed[controller].includes(handler);
}
