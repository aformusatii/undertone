import { createFileRoute, redirect } from '@tanstack/react-router';
import { loadDeviceState } from '@/player/device-state.ts';

// "/" has no page of its own: open the last folder this device browsed, or
// the music root on a fresh device (FR-046). The Users example is no longer
// the landing page.
export const Route = createFileRoute('/')({
  beforeLoad: () => {
    const lastView = loadDeviceState().lastView;
    if (lastView.startsWith('files/')) {
      throw redirect({ to: '/files/$', params: { _splat: lastView.slice('files/'.length) } });
    }
    throw redirect({ to: '/files' });
  },
});
