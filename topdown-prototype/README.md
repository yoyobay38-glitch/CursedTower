# The Cursed Tower — Top-Down Prototype

This folder is a separate workspace for the tabletop / top-down prototype.

## Purpose
Build and test the game's shared progression and dungeon structure in a simple top-down presentation before connecting those systems to the first-person 3D game.

## Design decisions
- 30–40 persistent floors.
- Hybrid floor generation: authored landmark rooms plus generated modular rooms and corridors.
- Floor layouts are generated once per run/seed and then saved; they do not reshuffle on death.
- The player keeps all discovered equipment, items, keys, and permanent upgrades after death.
- Weapons and armor are permanent inventory.
- Death leads to a progression screen and respawn.
- Shortcuts and unlocked doors remain open permanently.
- No combat system in this prototype. Enemies are represented as encounters / map tokens.

## Isolation rule
Keep all prototype code and assets inside this folder. Do not modify the existing first-person game, its entry points, or its scripts while building this prototype.

## Planned structure
- `index.html` — prototype entry point
- `styles.css` — interface and map presentation
- `src/` — game logic, generator, map editor, inventory, progression, persistence
- `data/` — floor themes, room modules, items, enemies, shortcuts
- `assets/` — icons and optional board-game visuals

## First milestone
A playable top-down test with one generated floor, a start and exit, room-to-room movement, pickups, locked doors, and a persistent save.
