import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { settingsQueryOptions } from '@/features/settings/api/settings.queries.ts';
import { startPlayRecorder } from './play-recorder.ts';

/**
 * Starts the session's single history recorder (US9). The server is the final
 * authority on `historyEnabled`; this keeps the client from even trying while
 * the owner has switched it off.
 */
export function usePlayRecorder(): void {
  const settings = useQuery(settingsQueryOptions);
  const enabled = useRef(settings.data?.historyEnabled ?? true);

  useEffect(() => {
    enabled.current = settings.data?.historyEnabled ?? true;
  }, [settings.data?.historyEnabled]);

  useEffect(() => startPlayRecorder({ isEnabled: () => enabled.current }), []);
}
