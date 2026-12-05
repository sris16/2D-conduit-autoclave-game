# G1064: Conduit Autoclave

## Overview
**G1064: Conduit Autoclave** is a single-screen 2D HTML5 Canvas logic game set in substation relay trenches. Navigate the trenches, cycle steam valves around plasma-conduit autoclave assemblies, and sterilize all sealed trays within safe pressure bands before drifting fog obscures the far-side target indicators.

## Core Mechanics
- **Steam Valves (`VENT` / `LOW` / `HIGH`)**: Cycle valves connected to each autoclave to regulate PSI.
- **Safe Pressure Bands**: Keep each autoclave's PSI inside the green safe band to sterilize its sealed tray (`0–100%`). Reaching `100 PSI` triggers an overpressure blowoff.
- **Far-Side Target Indicators**: Monitor all three autoclaves (`A-1`, `A-2`, `A-3`) from the far-right indicator panel.

## Levels
- **Level 1 (Controlled Tutorial Room)**: Master basic valve cycling and autoclave pressure alignment with no voltage surges.
- **Level 2 (High-Pressure Finale)**: Combine autoclave pressure control with patrolling **arcing voltage surges** while **drifting fog** rolls in from the far side.

## Controls
- **W / A / S / D** or **Arrow Keys**: Move through the relay trenches
- **E** or **Space**: Cycle the nearest steam valve
- **Mouse Click**: Click any steam valve directly on the canvas to cycle it
- **R** (or **RESTART** button): Instant restart

## How to Run
1. Serve the project directory with a local HTTP server (e.g. `python3 -m http.server 8000` or `start-server.ps1` on Windows).
2. Open `http://127.0.0.1:8000/` in a modern web browser.
