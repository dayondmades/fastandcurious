# Apex Dusk hero car: model pack

Files
- `car.glb` : the car, ready to load (about 25k triangles, 0.3 MB, 12 named materials).
- `build_car.py` : builds the same car in Blender. Edit the numbers, re-run, re-export.
- `preview.png` : what it should look like.

Original design. No real brand, logo or licensed shape.

## Rebuild or edit in Blender (with Blender MCP)
Run `build_car.py` (it clears the scene first). Headless: `blender -b -P build_car.py -- car.glb`.
All sizes live in the `P` block and the `ZT / ZB / HW` tables near the top. Colour: `P["paint"]`.
Do not rename objects: the game finds parts by name.

## Conventions
- Metres. glTF is Y-up, car FRONT = +Z, left = +X. Origin is on the ground, centred between the axles.
- Length 4.4, width about 2.04, height about 1.3.
- Wheel centres (ground origin): FL (+0.92, 0.38, +1.38), FR (-0.92, 0.38, +1.38), RL (+0.92, 0.38, -1.35), RR (-0.92, 0.38, -1.35). These match `tuning.ts`.
- Tyre radius 0.38, width 0.28. Wheel axle = X.

## Node tree
```
car_root
  body, cabin, wheel_wells, underbody, aero_kit, intakes, headlights,
  taillights, boost_glow, exhaust, spoiler, mirrors, hood_vents
  wheel_FL (steer pivot, rotate Y)
    wheel_FL_spin (rotate X to spin)
      tire_FL, rim_FL, spokes_FL, hubcap_FL, brake_disc_FL, caliper_FL
  wheel_FR, wheel_RL, wheel_RR  (same structure)
```

## Materials the game should drive
- `taillight` : raise `emissiveIntensity` when braking or drifting (default 1.3).
- `boost_glow` : raise to about 4 while boosting (default 0.25).
- `paint` : swap `color` to make rival cars (same model, different colours).

## Putting it in the game
Physics origin is 0.80 m above the ground (wheel connection y -0.08 + suspension 0.34 + radius 0.38).
1. Load with `useGLTF('/models/car.glb')`. Clone the scene.
2. Put `car_root` inside the chassis RigidBody at `position=[0, -0.80, 0]`.
3. Replace the box meshes and the placeholder wheels in `PlayerCar.tsx`.
4. Keep the existing wheel logic, but drive the GLB nodes `wheel_XX` (steer) and `wheel_XX_spin` (spin).
   Those nodes sit at ground-origin coordinates, so subtract the 0.80 offset: set
   `node.position.y = (mount.y - suspLen) + 0.80` each frame.
5. The body is about 2.04 m wide, so widen the chassis collider from 1.9 to about 2.0.
6. Enable shadows on `body`, `cabin` and the wheels only.

## Known limits (be honest with the user)
- Good arcade quality, not studio quality. Surfaces are smooth and the shapes are simple.
- Headlights are plain emissive shapes, and the cabin has no door lines or pillars.
- Fine for a phone game seen from behind at speed. A hand-modelled hero car can replace it later:
  keep the node names and the wheel pivots above and nothing else needs to change.
- Next upgrades worth doing: a second body style for rivals, a damaged or dirty variant, and decals.
