import { CanActivate, Injectable, NotFoundException } from '@nestjs/common';

/** true when ADS_ENABLED=true in .env */
export const adsEnabled = () => process.env.ADS_ENABLED === 'true';

/**
 * Put on any ads-related controller: when ADS_ENABLED is not "true",
 * its endpoints answer 404 "Advertising is turned off".
 */
@Injectable()
export class AdsEnabledGuard implements CanActivate {
  canActivate() {
    if (!adsEnabled()) throw new NotFoundException('Advertising is turned off');
    return true;
  }
}