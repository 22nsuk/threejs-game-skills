# Genre Design Patterns

Per-genre design vocabulary, difficulty shaping, and the tests that separate a real game from a scene you can move around in. The design brief, core loop contract, and level plan templates live in this skill's `SKILL.md` under "Design first".

## Contents

- Genre patterns (runner, racer, dogfight, tower defense, billiards, mini golf, boss, puzzle, turn-based, cozy/sandbox)
- Discrete-action loop and verification
- Difficulty and pacing
- Fun-factor tests

## Genre patterns

**Endless runner** — teach lanes or steering with an early safe segment. Alternate compression and release: dense hazard groups, then reward and visibility windows. Use distinct silhouettes and telegraphs for each obstacle role; choose the number of families from the planned decisions and scope. Ramp difficulty through speed, lane pressure, obstacle combinations, and reward placement.

**Arcade racer** — define the handling fantasy first (drift-heavy, grip, hover glide, combat, rally). Tracks need readable apexes, braking and drift cues, recovery width, landmarks, and route rhythm. Skill tests: racing line, boost timing, drift angle, traffic threading, shortcut risk.

**Dogfight / space shooter** — define engagement range, turn rate, projectile speed, lead or lock-on affordance, and escape options. Encounters need target readability, off-screen threat indicators, and moments to reacquire orientation. Waves should force movement rather than circular chasing.

**Tower defense** — define path topology, chokepoints, build zones, enemy archetypes, tower roles, economy cadence, and wave tells. Good maps create placement decisions rather than one obvious optimal tile. Waves test different tower roles and reveal upcoming enemy types before punishing.

**Billiards / pool / snooker** — physics and rules *are* the design. Readable shot aim, cue force, spin, turn state, legal-target feedback, foul feedback, camera reset. Level design is table readability: pockets, rails, ball colors, aim lines, shadows, overhead and low camera options.

**Mini golf** — each hole gets one clear read, one trick, and one risk/reward route. Escalate through ramps, banks, moving blockers, portals, split paths, gravity changes, timing windows. The first shot's outcome should be readable from the tee.

**Boss fight / action arena** — define phases, telegraphs, recovery windows, player punish windows, arena hazards, camera lock behavior. Every attack needs a readable tell, an avoid or defend option, impact feedback, and a cooldown. Later phases add combinations or arena pressure, not just health.

**Puzzle / physics** — state the rule each puzzle teaches. First puzzle teaches, second confirms, third twists. Incorrect attempts should reveal information; avoid hidden dependency chains that require guessing. Use real-time simulation only if physics is the rule being tested.

**Turn-based strategy / tile placement** — inspect board and available actions → preview/select → commit one legal move → resolve costs, adjacency, synergies, or opponent actions in defined order → show the new state and next options. Define turn ownership, end-turn/pass rules, ties and no-legal-move handling if relevant. Escalate through combinations or trade-offs, not mandatory time pressure.

**Cozy / creative sandbox** — choose an activity or arrangement → perform it → see a lasting or meaningful world change → choose the next activity. E.g. plant, water, and observe growth on the game's own clock; rearrange a garden and see the composition change. Define readable affordances and optional milestones, and continue freely if there is no win/loss. Do not add artificial scarcity, enemies, scores, deadlines, or a mandatory fail/retry loop just to create pressure.

## Discrete-action loop and verification

Choose rules and verification conditions from the brief before implementing. These apply to turn-based, non-physics puzzle, placement, or discrete cozy actions; hybrids also retain the checks for their real-time components.

- **State ownership:** Keep canonical board/world, inventory, turn and progress state in the game rules. Preview and render from it; animation completion, camera movement, and frame rate must not independently commit rules. Define the sequence validate → commit once → resolve → publish feedback; lock or reject duplicate/stale intents while resolving. Use a seeded RNG for rule outcomes; define when it advances.
- **Legal and illegal actions:** Test a known valid action from a representative initial state against expected board/resource/turn/progress changes. Test an invalid action and a canceled preview where supported: no unintended rule-state or RNG changes; only an explicitly designed penalty may change them. Verify real input produces the same outcome as the rule test.
- **Continuation and determinism:** Test a short multi-action sequence, including order-sensitive effects and the next legal action. Repeat with the same initial state, seed, and action sequence and compare rule outcomes. For untimed turns, waiting, rendering extra frames, or resizing must not consume turns or change rule state; allow designed world-clock progression and test its clock separately.
- **End and recovery:** Test no-legal-move, completion, retry, undo, or save/resume only where the design or supported interface requires them. Undo must restore the intended rule state (including RNG when replay is promised). If play is open-ended, prove continued interaction after the representative change or milestone instead of fabricating a terminal state.
- **Browser evidence:** Exercise actual pointer/keyboard/touch actions on target viewports, including selection/preview, valid commit, rejection/feedback, and the next choice. A screenshot or state-setting test hook alone does not prove playability. For cozy games without a numeric score, use a declared world/state change, not a score increase or avatar displacement.

## Difficulty and pacing

For challenge-driven games, use a curve, not random escalation: introduce one new concept at a time, combine known concepts once understood, and leave breathing space after high-pressure moments. Raise challenge through timing, density, speed, resource scarcity, enemy mix, or spatial constraint as appropriate. Keep early failures recoverable unless the genre is deliberately harsh. For relaxed play, pace discovery and optional milestones without requiring escalation or loss. Tune with named constants and record what changed.

Greybox first — simple shapes prove scale, route, timing, line-of-sight, collision, and pacing before art detail is worth building.

## Fun-factor tests

Iterate if any of these is true:

- The opening offers no real decision or meaningful activity at the intended cadence (within the first 30 seconds for fast real-time games).
- The player can ignore the main mechanic and still progress.
- The objective or available activity is unclear without reading the source.
- When failure exists, it happens before the player can understand why.
- When challenge exists, it is "more things" rather than better combinations.
- Actions and rewards change nothing meaningful about strategy, progression, the world, or feel.
- The space is decorative and does not shape decisions.
- The game is fun in the explanation but not in active play.

If the intended feeling does not emerge from the current mechanics, change mechanics or layout. Graphics do not fix missing dynamics.
