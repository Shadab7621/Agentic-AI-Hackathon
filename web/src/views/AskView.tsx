'use client';

import React from 'react';
import { AskCard } from '@/components/AskCard';

export function AskView() {
  return (
    <div className="page">
      <h1 className="sr">Ask</h1>
      <div className="two seven">
        <AskCard tall />
        <section className="card rl wide-only sticky">
          <h2>Before you see an answer</h2>
          <ul>
            <li>Code compares every amount in it with your forecast.</li>
            <li>An answer with a wrong number is held back, and you get the plain forecast.</li>
            <li>Code already knows the smallest fix. The AI only explains it.</li>
          </ul>
        </section>
      </div>
    </div>
  );
}
