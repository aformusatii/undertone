import { type FormEvent, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button.tsx';
import { Input } from '@/components/ui/input.tsx';
import { Label } from '@/components/ui/label.tsx';
import { loadDeviceState, saveDeviceState } from '@/player/device-state.ts';

/**
 * The device name (FR-047, US2): derived from the browser and OS on the first
 * visit ("Chrome on macOS"), renameable here, stored in localStorage only and
 * later attached to this device's history entries. Never sent as account data.
 */
export function DeviceNameField() {
  const [deviceName, setDeviceName] = useState(() => loadDeviceState().deviceName);

  function save(event: FormEvent) {
    event.preventDefault();
    const trimmed = deviceName.trim();
    if (trimmed === '') return;
    saveDeviceState({ deviceName: trimmed });
    toast.success('Device name saved on this device.');
  }

  return (
    <form onSubmit={save} className="flex flex-wrap items-end gap-3">
      <div className="min-w-52 flex-1 space-y-1.5">
        <Label htmlFor="device-name">Device name</Label>
        <Input
          id="device-name"
          value={deviceName}
          maxLength={200}
          onChange={(event) => setDeviceName(event.target.value)}
          placeholder="e.g. Kitchen phone"
        />
      </div>
      <Button type="submit" variant="outline" size="sm" disabled={deviceName.trim() === ''}>
        Save on this device
      </Button>
    </form>
  );
}
