# drone-dash

Disaster-response drone command dashboard: a field operator commands a swarm of
drones from one screen to gather intel and support relief efforts. The operator
has a high level view of the swarm and high level command instead of commanding
individual drones. The dashboard uses play based control of human swarm 
interaction instead of action-based.

The main monitoring view is the map view. The map consists of many features, all
in the service of clearity and lowering the cognitive strain of the operator.

The drones can collect video or image data, that data is immidiatly transformed
into a photo/videogrammetry. This 3D model is then layered on top of the map so,
that the operator has a almost live view of the site. The map can also tilt so that
the -grammatry model can be viewed from different angles. While tilted, the drones
are displayed via their icon, and a dotted line to the ground, and their altitude.

# tech

this is going to be a demo. React is fine. cesiumjs might be an option. most of 
the data can just be a big json config file. the dashboard should show a snapshot 
of a mission, something like mapping a forest fire, with a multitude of drones, and
a 3d model on the map, and controlls for the swarm.

# run

```
npm install
npm run dev    # http://localhost:5173
```

# 5-minute tour

A task-based walkthrough of everything the dashboard does. **The app also has this
tour built in** — the **? Tour** button in the top bar (auto-starts on first visit):

![in-app tour](docs/screenshots/tour-1-map.png)

The written walkthrough below uses real captures of the demo (in `docs/screenshots/`).
Each step notes which HSI control class it exercises — see "Choices & interactive
walkthrough" below for the research behind them. The in-app tour also cites the
sources per step (📖 line) with a full **References** modal (same list as the
Bibliography at the bottom; kept in sync via `src/data/references.ts`).

## 1. The map and the live 3D model

![overview](docs/screenshots/01-overview.png)

The main view is the map. The burn scar in the middle is the **photogrammetry model**
fused from swarm imagery, layered on the map. Gestures: **drag** = pan,
**right-drag** (two-finger on Mac) = rotate only, **Shift/⌘/Ctrl + drag** = tilt +
rotate, **⌘/Ctrl + click** = toggle 2D/3D, **scroll** = zoom — or the **2D / 3D**
buttons and **⤾ N** (reset north) in the top bar.

![tilted 3D](docs/screenshots/02-tilt-3d.png)

Tilt the map and the 3D model comes alive: every drone shows its **icon, a dotted
drop-line to the ground, and its altitude label**.

## 2. Draw the play area, split it into sectors (AREA tab)

![area edit](docs/screenshots/03-area-edit.png)

Right panel → **AREA**. **✏ Draw polygon**: click points on the map, double-click or
Enter to close (Esc cancels). **▭ Draw rectangle**: arm it and drag. Afterwards the
orange **vertex handles** are draggable (right-click deletes a vertex), the km² readout
is live, and "↺ Reset to default AO" restores the config polygon.

Then **÷ Divider — line** (click two points) or **〰 Divider — curve** (drag a freehand
curve). The play area is split along the divider into sectors **S1, S2, …** — the first
divider splits the whole play area. Applied divider lines are not kept on the map; the
new sector boundaries speak for themselves.

## 3. Per-sector parameters

![sectors + params](docs/screenshots/04-sectors-params.png)

Each sector row in the AREA tab has a **⚙** editor for **per-sector parameter
overrides** — altitude, speed, spacing, IR/LiDAR — all five. A sector override wins
over the global PARAMS values, applies live to airframes in that sector (watch the
drop-lines change when you tilt), and is adopted automatically when a survey play
assigns the sector. "clear override" falls back to the global values.

## 4. Group the swarm and target plays (left panel + PLAYS tab)

![groups + plays](docs/screenshots/05-groups-plays.png)

Left panel → **◉ Select**: click airframes in the list, then **Create group** — the
group is auto-named (ALPHA, BRAVO, …) and colored on the map and in the list.
**÷ Divide**: pick the number of groups, see the live split preview, Apply — all
airframes are divided into N spatially coherent groups (west → east).

In the **PLAYS** tab, the **target:** row (ALL / ALPHA / BRAVO / …) aims a play at one
group — e.g. "Survey S1" with target ALPHA tasks only ALPHA's airframes. Every play
lands in the event log and updates the drone list and map colors.

## 5. Plays = behavior & algorithm selection (PLAYS tab)

The play grid is the **behavior/algorithm selection** control class: survey a sector,
focus/orbit a hotspot (select one on the map first), perimeter sweep, disperse, hold,
resume, RTB — plus the swarm **algorithm** picker (boids / lawn-mower coverage /
leader–follower).

## 6. Environmental influence: virtual beacons (ENV tab)

![beacons in 3D](docs/screenshots/06-beacons-3d.png)

**ENV** = control via the environment, not the swarm. Pick a field type (**⊕ attractive
/ ⊖ repulsive**) and a shape:

- **● Circle** — click the center, drag for the radius, release to place
- **⬠ Polygon (pen)** — click points, double-click/Enter to close
- **〰 Stroke / wall** — drag a freehand line; thickness slider sets the wall width

Beacons render as translucent 3D volumes (cylinder / prism / wall) when tilted, and
drones inside a beacon light up with its color.

## 7. Leader selection (LEADER tab)

![leader](docs/screenshots/07-leader.png)

Pick a **leader airframe** — it gets a gold ★ marker on the map and followers are
labeled "Follow X" in the list (auto-switches the algorithm to leader–follower). The
**teleop pad** commands the leader's heading; the swarm's own algorithms handle the
rest.

## Choices & interactive throught
The dashboard is design for autonomously using multiple drones. The decisions are
based on reseach about human-swarm interaction (HSI). This area of UX design is 
focused on how can we design interaction to multiple autononous vehicles that are 
capable on making complex decisions with reseach developements. De reseach does
not focus on controlling drones individually, but more how can we create new ways
of interactions that one operator can command not just a small fleet of 4 but
potencially hundreds of drones in one swarm. The reseach about HSI is still ongoing
but this dashboard is based on a couple research papers that I have found.

Drone footage from the swarm is transformed into a 3D photogrammetry and is directly
displayed on the map to help with situational awareness of the operator. These type
of AR dashboard have been overwelmingly prefered by operators (Barca, 2026).

it uses play-based actions (Verhagen et al., 2026). Instead of the action based model, in play based actions,
the drones are capable of making desisions based on algorithms. 
The operator is setting the play-actions, play-parameters, play-environment (Barca, 2026) (Verhagen et al., 2026). "In the play-based control condition, operators will activate one or more of the three plays map environment, monitor fire, and evacuate bystanders. They will also adjust the priority levels of each play. The drone swarm will then autonomously distribute drones across active plays in proportion to priority. These plays consist of a predefined sequence of the available actions in the action-based control condition. For example, the evacuate bystanders play consists of the actions go to point, follow moving target, and fly path (to safe zone)." (Verhagen et al., 2026)

The swarm can be easily grouped, and given play-actions. Based on research, assigning
a leader to a group can help operators with cognitive load by just commanding the
leader of the group. (Olapade & Flores, 2026)

The play area can be easily divided and play parameters can be set per division/sector.
This way, an open field, a forrest, and a location with civilians can have different 
play parameters such as; amount of caustion excercised by the drones, speed limits,
altitude limits, etc.

By making repeling and atracting beacons/areas on the map, the drones can be kept
out of dangerous locations, or focus on more intressing areas.


## implementation notes

- React + TypeScript + Vite, MapLibre GL. The base style is fully local (dark
  background + OSM raster tiles darkened via raster paint properties, so the app
  works even offline — only street tiles need the network)
- the "photogrammetry" is a procedurally generated terrain mesh (burn scar) rendered
  by three.js inside a MapLibre custom 3D layer, camera locked to the map — tilt +
  rotate with Shift/⌘/Ctrl + drag (custom handler; right-drag rotates only) or the 2D/3D buttons
- drones/hotspots/base/sectors are HTML/SVG overlays projected with the map's 3D
  projection matrix every frame; while tilted, drones get a dotted drop-line to the
  ground + altitude label
- **drone grouping** (left panel): ◉ Select — click airframes in the list, "Create group"
  (auto-named ALPHA/BRAVO/…, colored); ÷ Divide — split all airframes into N groups
  (slider, live size preview, assigned spatially west→east). Groups color the drones on
  the map + chips in the list, and the PLAYS panel has a target selector (ALL / group)
  so a play can task a single group
- all mission data lives in `src/data/mission.json` (swarm, hotspots, model,
  log); the sim is a snapshot — controls update state, the drone list, colors on the
  map, and the event log, but don't move airframes
- **AREA** tab — play-area editor: draw a new AO polygon by clicking points
  (double-click/Enter to close, Esc to cancel) or drag a rectangle; afterwards drag
  the vertex handles to reshape (right-click a vertex to delete). Live km² readout;
  reset to the default AO from `mission.json`. **Dividers**: draw a line (two clicks)
  or a freehand curve across the play area to split the sectors it crosses
  (polygon split via `polygon-clipping`; pieces relabeled S1..Sn and the survey plays
  regenerate to match). There are no default sectors — the first divider splits the
  play area itself; redrawing the play area clears the sectors. Each sector row has a
  ⚙ editor for **per-sector parameter overrides** (altitude/speed/spacing/IR/LiDAR) —
  sector override wins over the global PARAMS values, is applied live to airframes in
  that sector, and is adopted when a survey play assigns the sector
- swarm control follows the four HSI classes from the literature, as tabs in the right
  panel ("SWARM CONTROL"):
  - **PLAYS** — i) behavior & algorithm selection: preset plays (survey/focus/orbit/
    perimeter/disperse/hold/rtb) + swarm algorithm picker (boids / coverage / leader–follower)
  - **PARAMS** — ii) parameter setting: cruise altitude, speed, spacing sliders + sensor
    toggles (altitude applies live to airborne airframes — watch the drop-lines in 3D)
  - **ENV** — iii) environmental influence: virtual beacons as potential fields with a
    selectable attract/repel type and three shapes — **circle** (click center, drag radius),
    **polygon** (pen-tool clicks, dbl-click/Enter to close), **stroke/wall** (freehand drag +
    thickness slider). Rendered as translucent 3D volumes (cylinder / prism / wall) in tilted
    view; drones inside a beacon light up
  - **LEADER** — iv) leader selection: designate a leader airframe (gold marker, followers
    labeled "Follow X") and command its heading with a teleop pad


## Bibliography
Verhagen, R., Kox, E., Norén, A., Lingam, N., & van Doorn, E. (2026). Modular Testbed for Human-Autonomy Teaming: A Drone Swarm Firefighting Demonstration. Proceedings of the Human Factors and Ergonomics Society Annual Meeting, 10711813261498720. https://doi.org/10.1177/10711813261498720

Olapade, M., & Flores, H. (2026, juni 11). Human-Centered Autonomous Drone Deployments: A Comprehensive Survey on Applications, Challenges, and Future Directions. ResearchGate. https://doi.org/10.21203/rs.3.rs-9971201/v1

Barca, J. C. (2026). A review of human swarm interaction. ResearchGate. https://doi.org/10.11591/ijra.v15i1.pp80-88

da Silva Tchilian, R., Moreno, U. F., & Netto, M. (2024). Human–swarm interaction simulation platform to assess sense of agency. *Journal of Control, Automation and Electrical Systems*, 35(2), 235–251. https://doi.org/10.1007/s40313-023-01058-6
