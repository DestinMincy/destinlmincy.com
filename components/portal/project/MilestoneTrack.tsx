import type { CSSProperties } from "react";

import { HexMark } from "./HexMark";
import {
  isMilestoneDone,
  milestoneHexTone,
  trackCaption,
  type TrackMilestone,
} from "./format";

/**
 * Hex milestone progress track (P01, P02, P04). The connector after a
 * milestone turns green once the next milestone is approved too. On phone the
 * track stacks and the connectors drop away.
 */
export function MilestoneTrack({ milestones }: { milestones: TrackMilestone[] }) {
  if (milestones.length === 0) return null;
  return (
    <ol className="pp-track" style={{ "--pp-steps": milestones.length } as CSSProperties}>
      {milestones.map((m, index) => {
        const next = milestones[index + 1];
        const caption = trackCaption(m);
        return (
          <li key={m.id} className="pp-track__step">
            <div className="pp-track__mark">
              <HexMark tone={milestoneHexTone(m)} />
              {next ? (
                <span
                  aria-hidden="true"
                  className={`pp-track__line${isMilestoneDone(next.status) ? " pp-track__line--done" : ""}`}
                />
              ) : null}
            </div>
            <p className="pp-track__title">{m.title}</p>
            <p className={`pp-track__caption${caption.strong ? " pp-track__caption--strong" : ""}`}>
              {caption.text}
            </p>
          </li>
        );
      })}
    </ol>
  );
}
