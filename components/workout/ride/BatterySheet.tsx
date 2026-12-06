"use client";

import React from "react";
import { Button } from "@/components/ui/Button";
import { HINT, META } from "@/components/ui/Metric";
import { Sheet } from "@/components/ui/Sheet";
import { openNativeAppSettings } from "@/services/webview-bridge";

/**
 * The one screen about battery settings (docs/design/CYCLING.md, Phase 6):
 * some phones stop background apps, and a recording with them. It opens the
 * app's own settings page, where Battery is one tap away.
 */
export function BatterySheet({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      title="Keep recording with the screen off"
      footer={
        <Button
          size="xl"
          fullWidth
          onClick={() => {
            openNativeAppSettings();
            onClose();
          }}
        >
          Open app settings
        </Button>
      }
    >
      <div className="space-y-2">
        <p className={META}>Some phones stop apps in the background to save battery, and a recording stops with them.</p>
        <p className={META}>
          In the app settings, open Battery and choose Unrestricted. Some phones call it No restrictions or Allow background
          activity.
        </p>
        <p className={HINT}>The names differ from phone to phone.</p>
      </div>
    </Sheet>
  );
}

export default BatterySheet;
