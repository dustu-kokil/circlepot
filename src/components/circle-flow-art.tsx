"use client";

import { Pause, Play } from "lucide-react";
import { useState } from "react";

const recipients = ["right", "top", "left"] as const;

export function CircleFlowArt() {
  const [paused, setPaused] = useState(false);
  const [turn, setTurn] = useState(0);

  return (
    <figure className="hero-art" data-paused={paused} data-recipient={recipients[turn]}>
      <div className="flow-scene" aria-hidden="true">
        <div className="hero-art-grid" />
        <div className="art-orbit art-orbit-outer" />
        <div className="art-orbit art-orbit-inner" />
        <div className="hero-coin hero-coin-back" />
        <div className="hero-coin hero-coin-face"><span /><span /><span /><span /></div>
        <div className="flow-member flow-top"><span /></div>
        <div className="flow-member flow-left"><span /></div>
        <div className="flow-member flow-right"><span /></div>
        <i className="flow-packet flow-top" />
        <i className="flow-packet flow-left" />
        <i className="flow-packet flow-right" />
        <i className="flow-packet flow-payout" />
        <span className="hero-art-corner corner-top" /><span className="hero-art-corner corner-bottom" />
      </div>
      <figcaption className="flow-caption">
        <span className="sr-only">Example round. Three members contribute, two approve, and the pot goes to the member whose turn it is.</span>
        <div aria-hidden="true">
          <span className="flow-caption-label">Example round</span>
          <span className="flow-caption-steps">
            <span onAnimationIteration={() => setTurn((current) => (current + 1) % recipients.length)}>Members contribute</span>
            <span>Two members approve</span>
            <span>The next member receives the pot</span>
          </span>
        </div>
        <button className="flow-playback" type="button" aria-label={paused ? "Play circle animation" : "Pause circle animation"} onClick={() => setPaused(!paused)}>
          {paused ? <Play size={16} /> : <Pause size={16} />}
        </button>
      </figcaption>
    </figure>
  );
}
