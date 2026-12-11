---
name: threejs-game-ui-designer
description: "Design premium Three.js game UI: HUDs, menus, overlays, pause/win/lose screens, settings, icon controls, touch UI, typography, responsive layout, safe areas, text fit, and UI/world cohesion. Use for HUD and overlay layout or styling; not for 3D scene rendering, shaders, or VFX (threejs-aaa-graphics-builder, threejs-aaa-vfx-builder)."
---

# Three.js Game UI Designer

Make game UI intentional, readable, responsive, and specific to the genre.

Resolve `<this-skill-dir>` from the actual loaded skill file; resolve sibling skills beside it before runner-discovered alternatives. Use only accessible resources and runtime tools; report unavailable captures or measurements as unverified, not as passing evidence.

Preserve the user's requested scope and style. For a narrow HUD fix, retain the existing design and check the changed state and target viewports. For a complete UI pass, use the full workflow below. Mobile input is required when mobile is a target, not because a desktop-only game has UI.

## Reference

`references/ui-patterns.md` — hierarchy and required states, HUD zones, menus, touch controls, responsive constraints, style cohesion, state wiring, and access and comfort. Read it before designing HUDs, menus, overlays, touch controls, or responsive layout.

Load `threejs-image-generator` when logos, icons, GUI art, faction marks, menu backgrounds, or 2D HUD assets would raise the quality. `threejs-3d-generator` only for genuine 3D menu objects and diegetic props, not flat HUD elements.

## With a general interface-design skill

When the user also loads a general interface-design or accessibility skill, both apply to the game's DOM surfaces and neither replaces the other. That skill keeps its own criteria and report format for what it measures: text contrast, focus, target size, text scaling, motion preferences. This skill keeps what is specific to a game: HUD zones and play-path clearance, state wiring, touch intents, canvas overlay traps, and cohesion with the world. For equivalent metrics under the same conditions, apply the stricter compatible threshold (e.g. larger minimum touch target). Resolve other conflicts against applicable higher-priority requirements, user scope, and the game's functional constraints; state routine reversible assumptions and ask before material unresolved choices. Exempt only parts that genuinely need a two-dimensional play layout; record the specific check and reason. Keep ordinary reflow, text scaling, focus, contrast and target-size requirements on applicable HUD content, menus, settings, and dialogs. When no such skill is loaded, the access and comfort section of `references/ui-patterns.md` is the floor.

## Workflow

1. Capture desktop and mobile screenshots of what exists.
2. Inventory the UI states the design actually has: gameplay, pause, settings, applicable fail/retry or win/milestone, loading, touch controls.
3. Set the hierarchy: survival and status, then objective, then feedback, then flavor.
4. Replace utility stat cards with authored clusters, meters, badges, icons, alerts, and modal states.
5. Use stable dimensions, safe-area padding, text-fit constraints, and hover/pressed/focus/disabled states.
6. Wire UI to game state rather than duplicating game rules inside UI code.
7. Check text fit and overlap with the longest likely values, safe areas, touch targets, and real state changes on both viewports.
8. Check access and comfort: text contrast against real scene backgrounds, keyboard and button activation paths, input isolation, announcements, the live player's motion setting and flash safety per `references/ui-patterns.md`.

## What goes wrong

A generic dashboard of stat cards · UI covering the player, threats, or the next decision · text that shifts and clips on mobile · decorative panels that reduce readability · touch controls that look right but emit no intents.

## Report

UI intent and states covered, files changed, target-viewport screenshots, text-fit and overlap findings, safe-area and touch-target evidence where applicable, access and comfort checks with what was measured, and remaining risks. Feed these results into the lead's consolidated pass rather than rerunning unchanged game-wide checks.
