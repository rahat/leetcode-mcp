import { AUTH_HELP } from '../leetcode/client.js';
import { READ_ONLY, safe, type ToolContext } from './shared.js';

export function registerAuthTools({ server, api }: ToolContext): void {
  server.registerTool(
    'auth_status',
    {
      title: 'Session status',
      description:
        'Check whether LeetCode session cookies are configured and valid, and whether the account has Premium (needed for company frequency and locked editorials).',
      inputSchema: {},
      annotations: { ...READ_ONLY, idempotentHint: false },
    },
    safe(async () => {
      if (!api.hasCredentials) {
        return `**Not signed in.** No session cookies are configured, so only public data is available.\n\n${AUTH_HELP}`;
      }
      const s = await api.userStatus();
      if (!s.isSignedIn) {
        return `**Session invalid or expired.** Cookies are configured but LeetCode does not recognise them.\n\n${AUTH_HELP}`;
      }
      return [
        `**Signed in** as \`${s.username}\`.`,
        s.isPremium
          ? '**Premium: yes.** Company frequency (get_company_problems) and Premium editorials are available.'
          : '**Premium: no.** Company problem lists, frequency and Premium editorials will stay locked; everything else works.',
      ].join('\n\n');
    }),
  );
}
