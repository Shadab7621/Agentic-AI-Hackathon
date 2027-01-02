'use client';

import React from 'react';
import { useApp } from './AppProvider';

export function AiSwitch() {
  const { aiOn, toggleAi } = useApp();
  return (
    <label className="sw">
      AI
      <input type="checkbox" role="switch" checked={aiOn} onChange={() => void toggleAi()} />
    </label>
  );
}
