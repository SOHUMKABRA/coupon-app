import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import appConfigFn from '../../../app.config';

import { ErrorBoundary } from '@/components/error-boundary';
import { GMAIL_REDIRECT_URI, GmailSection } from '@/components/gmail-section';

/**
 * Guards against the crash from the first device build: Google's useAuthRequest throws
 * during render without a client id, and its redirect builder can throw depending on the
 * build environment. These tests render the real Gmail section (real expo-auth-session
 * Google provider) on the Android preset, with a client id set.
 */

jest.mock('@/services/gmail', () => ({
  GMAIL_CLIENT_ID: '123-test.apps.googleusercontent.com',
  GMAIL_SCOPES: ['openid', 'email', 'https://www.googleapis.com/auth/gmail.readonly'],
  getGmailAccount: jest.fn().mockResolvedValue(null),
  connectGmail: jest.fn(),
  disconnectGmail: jest.fn(),
  syncGmailOffers: jest.fn(),
}));
jest.mock('@/state/app-data', () => ({ useAppData: () => ({ index: {}, reload: jest.fn() }) }));
jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => ({}) }));

describe('GmailSection', () => {
  it('renders the Connect button when a client id is configured (no crash)', async () => {
    await render(<GmailSection />);
    expect(await screen.findByText('Connect Gmail')).toBeTruthy();
  });

  it('returns to a URL scheme the app actually registers', () => {
    const appConfig = appConfigFn({ config: {} } as Parameters<typeof appConfigFn>[0]);
    const schemes = ([] as (string | undefined)[]).concat(appConfig.scheme);

    expect(GMAIL_REDIRECT_URI).toMatch(/^[a-z0-9.]+:\/oauthredirect$/i);
    // On the phone the scheme is the real application id, which the config registers.
    expect(schemes).toContain(appConfig.android?.package);
  });
});

describe('ErrorBoundary', () => {
  it('shows the fallback instead of crashing when a child throws', async () => {
    const Boom = () => {
      throw new Error('boom');
    };
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    await render(
      <ErrorBoundary name="test" fallback={<Text>Gmail is unavailable</Text>}>
        <Boom />
      </ErrorBoundary>,
    );
    expect(screen.getByText('Gmail is unavailable')).toBeTruthy();
    error.mockRestore();
    warn.mockRestore();
  });
});
