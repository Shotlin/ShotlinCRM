'use client';

import { ShotlinLogo } from './ShotlinLogo';

import { useEffect, useState } from 'react';

// The drawing uses the same vector geometry at mobile and UHD sizes.
export function StudioIntro() {
  const [skip,setSkip] = useState(false);
  useEffect(()=>{
    const finish=()=>setSkip(true);
    const events=['pointerdown','keydown','wheel','touchstart'];
    events.forEach(event=>window.addEventListener(event,finish,{passive:true}));
    const timer=window.setTimeout(finish,2400);
    return ()=>{
      window.clearTimeout(timer);
      events.forEach(event=>window.removeEventListener(event,finish));
    };
  },[]);
  if(skip) return null;
  return <div className="studio-intro" aria-hidden="true">
    <svg viewBox="0 0 600 340" fill="none" className="w-full max-w-2xl">
      <defs>
        <linearGradient id="studio-cloud" x2=".25" y2="1">
          <stop stopColor="var(--color-text-white)"/>
          <stop offset="1" stopColor="var(--sign-paper)"/>
        </linearGradient>
        <linearGradient id="studio-edge" x2="1" y2=".6">
          <stop stopColor="var(--color-text-tertiary)"/>
          <stop offset=".6" stopColor="var(--sign-ink)"/>
          <stop offset="1" stopColor="var(--color-text-secondary)"/>
        </linearGradient>
        <path id="studio-puff" d="M30 88C-7 88-7 40 27 37C33-5 95-9 108 32Q131 19 148 48C184 50 179 88 154 88Z"/>
        <g id="studio-bank">
          <use href="#studio-puff" y="6" fill="var(--sign-line)"/>
          <use href="#studio-puff" fill="url(#studio-cloud)"/>
        </g>
      </defs>
      <g className="studio-drift"><use href="#studio-bank" x="70" y="60"/><use href="#studio-bank" x="370" y="112"/></g>
      <ellipse cx="300" cy="290" rx="106" ry="9" fill="var(--sign-line)" className="studio-shadow"/>
      <g className="studio-window">
        <rect x="169" y="76" width="264" height="174" rx="22" fill="url(#studio-edge)"/>
        <rect x="166" y="68" width="264" height="174" rx="22" fill="var(--sign-ink)" stroke="url(#studio-edge)" strokeWidth="3"/>
        <g fill="var(--sign-fire)"><circle cx="191" cy="90" r="5"/><circle cx="207" cy="90" r="5"/><circle cx="223" cy="90" r="5"/></g>
        <path d="M166 108H430" stroke="var(--color-text-tertiary)" opacity=".5"/>
        <path className="studio-code" d="M266 150L238 174L266 198M312 139L285 209M332 150L360 174L332 198" stroke="var(--sign-paper)" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round"/>
      </g>
      <g className="studio-paper">
        <rect x="327" y="135" width="122" height="152" rx="13" fill="var(--sign-line)"/>
        <rect x="324" y="128" width="122" height="152" rx="13" fill="url(#studio-cloud)" stroke="var(--color-border-button-default)"/>
        <path d="M345 154h46M345 175h79M345 189h79M345 203h50" stroke="var(--color-text-tertiary)" strokeWidth="5" strokeLinecap="round"/>
        <path className="studio-script" d="M342 252q61-64 31-14t16-3q-4 25 10 6t7 5l22-5" stroke="var(--color-text-error-primary)" strokeLinecap="round" strokeWidth="4"/>
      </g>
      <g className="studio-front"><use href="#studio-bank" transform="translate(92 196) scale(.76)"/></g>
    </svg>
    <ShotlinLogo/>
  </div>;
}
