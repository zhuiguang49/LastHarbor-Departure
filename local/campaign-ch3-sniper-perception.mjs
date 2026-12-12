import { SNIPER_CONFIG } from './campaign-ch3-sniper-config.mjs'

// A finite cone follows the watch animation. Only an unobstructed sample
// in the current cone can initiate a tracking animation.
export function createSniperPerception(g, { getEye, getMuzzle }, config=SNIPER_CONFIG) {
  const T=g.THREE, forward=new T.Vector3(-Math.sin(config.yaw),0,-Math.cos(config.yaw))
  const threshold=Math.cos(config.horizontalFovDegrees*Math.PI/360)
  let samples=0,visibleSamples=0,yaw=config.yaw
  function face(angle) {
    yaw=Math.atan2(Math.sin(angle),Math.cos(angle))
    forward.set(-Math.sin(yaw),0,-Math.cos(yaw))
    return yaw
  }
  // A sustained exposed approach outside the current cone attracts attention.
  // No free-running scan or return-to-home timer. Occlusion leaves yaw untouched.
  let sampleIn=0,noticed=0
  function reset(angle){sampleIn=noticed=0;return face(angle)}
  function watch(dt){
    if(!(dt>0&&Number.isFinite(dt)))return yaw
    sampleIn-=dt
    if(sampleIn>1e-8)return yaw
    sampleIn=.25
    const point=visiblePoint(true)
    if(!point){noticed=0;return yaw}
    const delta=point.sub(getEye()).setY(0).normalize()
    if(delta.dot(forward)>=threshold){noticed=0;return yaw}
    if(++noticed<5)return yaw
    noticed=0
    return face(Math.atan2(-delta.x,-delta.z))
  }
  function clear(from,to) {
    const direction=to.clone().sub(from),distance=direction.length()
    if(distance<1e-5)return false
    const hit=g.physics.raycast(from,direction.multiplyScalar(1/distance),distance)
    return !hit || hit.dist>=distance-config.worldEpsilon
  }
  function visiblePoint(peripheral) {
    if(!g.player.alive || g.player.enabled===false)return null
    const capsule=g.player.captureCampaignCollider(),eye=getEye(),muzzle=getMuzzle()
    const offset=capsule.position.clone().sub(eye),distance=offset.length()
    if(distance>config.range || distance<1)return null
    const flat=offset.clone().setY(0).normalize()
    if(!peripheral&&flat.dot(forward)<threshold)return null
    const side=new T.Vector3(-flat.z,0,flat.x),r=capsule.radius,h=capsule.height
    // Upper torso, head, shoulders, then exposed lower body. The top/bottom
    // points stay inside the native rounded capsule rather than a guessed AABB.
    const points=[[0,h-r-.12],[0,h-r*.35],[-r*.65,h-r-.18],[r*.65,h-r-.18],
      [0,Math.max(r,h*.45)],[-r*.65,r+.15],[r*.65,r+.15],[0,r*.5]]
    for(const [x,y] of points) {
      const point=capsule.position.clone().addScaledVector(side,x);point.y+=y;samples++
      const direction=point.clone().sub(eye)
      if(direction.length()>config.range || !peripheral&&direction.setY(0).normalize().dot(forward)<threshold)continue
      if(clear(eye,point) && clear(muzzle,point)){visibleSamples++;return point}
    }
    return null
  }
  return {getVisibleTarget:()=>visiblePoint(false),watch,face,reset,snapshot:()=>({samples,visibleSamples,yaw,horizontalFovDegrees:config.horizontalFovDegrees,range:config.range})}
}
