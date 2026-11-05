import { Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { OAuth2Client } from 'google-auth-library';

export interface GoogleProfile {
  googleId: string;
  email: string;
  name: string;
  picture?: string;
}

/**
 * Checks the "credential" (ID token) the Google Sign-In button gives the website.
 * Google signs it; we verify the signature and that it was issued for OUR client id.
 */
@Injectable()
export class GoogleService {
  private readonly clientId = process.env.GOOGLE_CLIENT_ID;
  private readonly client = new OAuth2Client();

  async verify(credential: string): Promise<GoogleProfile> {
    if (!this.clientId) {
      throw new ServiceUnavailableException('Google sign-in is not configured (GOOGLE_CLIENT_ID missing)');
    }

    let payload;
    try {
      const ticket = await this.client.verifyIdToken({ idToken: credential, audience: this.clientId });
      payload = ticket.getPayload();
    } catch {
      throw new UnauthorizedException('Google sign-in failed. Please try again.');
    }

    if (!payload?.sub || !payload.email) throw new UnauthorizedException('Google did not return an email');
    if (!payload.email_verified) throw new UnauthorizedException('Your Google email is not verified');

    return {
      googleId: payload.sub,
      email: payload.email.toLowerCase(),
      name: payload.name || payload.email.split('@')[0],
      picture: payload.picture,
    };
  }
}
