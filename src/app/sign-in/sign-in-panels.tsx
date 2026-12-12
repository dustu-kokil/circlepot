"use client";

import { type ReactNode, useRef, useState } from "react";

export function SignInPanels({ children, artwork }: { children: ReactNode; artwork: ReactNode }) {
  const track = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);

  function showPanel(index: number) {
    const viewport = track.current;
    if (viewport) viewport.scrollTo({ left: index * viewport.clientWidth });
  }

  return (
    <>
      <div className="sign-in-switcher" role="group" aria-label="Sign-in panels">
        <button type="button" aria-pressed={active === 0} aria-controls="sign-in-slides" onClick={() => showPanel(0)}>Sign in</button>
        <button type="button" aria-pressed={active === 1} aria-controls="sign-in-slides" onClick={() => showPanel(1)}>Animation</button>
      </div>
      <div id="sign-in-slides" className="sign-in-slides" ref={track} onScroll={(event) => {
        const { scrollLeft, clientWidth } = event.currentTarget;
        setActive(scrollLeft > clientWidth / 2 ? 1 : 0);
      }}>
        <div className="sign-in-slide">{children}</div>
        <div className="sign-in-slide">{artwork}</div>
      </div>
    </>
  );
}
