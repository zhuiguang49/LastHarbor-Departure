// Only cancel actions belonging to the current activation of this owner.
// The same native robot objects may be reused across chapters.
export function bindRobotCancellation(g, owns) {
  const cancel = () => {
    const { list, debug } = g.enemies
    for (const bolt of debug.bolts) if (bolt.on && owns(bolt.owner, bolt.ownerId)) bolt.on = false
    for (const actor of list) {
      if (!actor.alive || !owns(actor, actor.id)) continue
      if (actor.type === 'hound' && ['aim', 'tele', 'burst', 'wind', 'lunge'].includes(actor.es)) {
        debug.ctx.releaseToken(actor)
        actor.es = 'move'; actor.esT = actor.shots = actor.speed = 0
      } else if (actor.type === 'gull' && actor.atk !== 'idle') {
        debug.ctx.releaseToken(actor)
        actor.atk = 'idle'; actor.atkT = actor.shots = actor.flare = 0
      }
    }
  }
  const onState = ({ state }) => { if (state !== 'playing') cancel() }
  const onKilled = ({ enemy }) => {
    if (!enemy || !owns(enemy, enemy.id)) return
    // Q_ still plays its falling animation and FX. Suppress only the delayed
    // damage callback belonging to this activation of the pooled actor.
    if (enemy.type === 'gull') enemy.campaignCrashCancelledId = enemy.id
    for (const bolt of g.enemies.debug.bolts) {
      if (bolt.on && bolt.owner === enemy && bolt.ownerId === enemy.id) bolt.on = false
    }
  }
  g.events.on('enemy:killed', onKilled)
  g.events.on('game:state', onState)
  g.events.on('player:dead', cancel)
  return () => {
    g.events.off('enemy:killed', onKilled)
    g.events.off('game:state', onState)
    g.events.off('player:dead', cancel)
  }
}
