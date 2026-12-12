import { validCrossingHeight } from './campaign-layout.mjs'
// The yard has a south entrance, a continuous western middle lane and an
// eastern exit. Each boundary spans every legal approach, including the
// maintenance detour, rather than a trigger on the centreline of an aisle.
import { CH2, CH2_SECTIONS } from './campaign-ch2-layout.mjs'

// The open maintenance door is at x=-60. Players can turn back for
// supplies anywhere in the first 7.5 m, without starting a timer.
export const CH2_FIRST_TRIGGER_X=CH2.links[0].x-7.5
export function chapter2Depth(point) {
  if (!point) return 0
  const {x,y,z}=point, b=CH2.bounds
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) ||
      x<b.minX || x>b.maxX || z<b.minZ || z>b.maxZ || y<-.5 || y>10) return 0
  // A gap between section rectangles is still part of the preceding
  // encounter. Crossing a threshold on the outside of a booth counts.
  if (z>=CH2_SECTIONS[2].bounds.minZ) return 3
  if (z>=CH2_SECTIONS[1].bounds.minZ && x<=CH2_SECTIONS[1].bounds.maxX) return 2
  return x<=CH2_FIRST_TRIGGER_X?1:0
}

// activeSections is the persistent high-water mark. Returning to an earlier
// aisle never revives a cohort or invalidates a legal later checkpoint.
export function validChapter2Progress(infected,flags,position) {
  const sections=infected.activeSections
  if (!Array.isArray(sections) || sections.length>CH2_SECTIONS.length ||
      sections.some((id,i)=>id!==CH2_SECTIONS[i].id)) return false
  if (infected.finished!==flags.berth6Reached ||
      infected.enabled!==(flags.chapter2Entered && !flags.berth6Reached)) return false
  if (!flags.chapter2Entered) return !infected.finished && !sections.length
  if (flags.berth6Reached) return sections.length===CH2_SECTIONS.length
  // Older entry saves may already contain S1. Preserve those actors.
  if (!flags.chapter2IntroRead && sections.length>1) return false
  return sections.length>=chapter2Depth(position)
}

function crossedOpening(previous,point,{x,minZ,maxZ},direction) {
  if (!previous || !point || !validCrossingHeight(previous.y) || !validCrossingHeight(point.y) ||
      (previous.x-x)*direction>0 || (point.x-x)*direction<=0 ||
      !(Math.hypot(point.x-previous.x,point.y-previous.y,point.z-previous.z)<4)) return false
  const t=(x-previous.x)/(point.x-previous.x)
  const z=previous.z+(point.z-previous.z)*t
  return z>minZ && z<maxZ
}

export const crossedChapter2Entrance=(previous,point)=>crossedOpening(previous,point,CH2.links[0],-1)
export const crossedChapter2Exit=(previous,point)=>crossedOpening(previous,point,CH2.links[1],1)
